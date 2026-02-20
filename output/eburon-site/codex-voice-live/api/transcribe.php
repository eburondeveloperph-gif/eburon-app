<?php

declare(strict_types=1);

require __DIR__ . '/common.php';

function get_deepgram_api_key(): string {
    $candidates = [
        getenv('DEEPGRAM_API_KEY') ?: '',
        trim((string)@file_get_contents('/home/u420196963/.deepgram_api_key')),
        trim((string)@file_get_contents('/home/u420196963/.config/eburon/deepgram_api_key')),
    ];

    foreach ($candidates as $value) {
        if ($value !== '') {
            return $value;
        }
    }

    return '';
}

function extract_deepgram_transcript(array $payload): string {
    $channels = $payload['results']['channels'] ?? null;
    if (!is_array($channels) || empty($channels[0]['alternatives'][0]['transcript'])) {
        return '';
    }

    $text = (string)$channels[0]['alternatives'][0]['transcript'];
    return trim($text);
}

function deepgram_transcribe(string $key, string $tmpName, string $mime): array {
    $audioBytes = @file_get_contents($tmpName);
    if ($audioBytes === false || $audioBytes === '') {
        return ['ok' => false, 'error' => 'Could not read uploaded audio file'];
    }

    $url = 'https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&punctuate=true&detect_language=true';
    $ch = curl_init($url);

    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => [
            'Authorization: Token ' . $key,
            'Content-Type: ' . ($mime !== '' ? $mime : 'audio/webm'),
        ],
        CURLOPT_POSTFIELDS => $audioBytes,
        CURLOPT_TIMEOUT => 120,
    ]);

    $body = curl_exec($ch);
    $error = curl_error($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($body === false) {
        return ['ok' => false, 'status' => 0, 'error' => $error ?: 'Deepgram cURL request failed'];
    }

    $json = json_decode($body, true);
    if (!is_array($json)) {
        return ['ok' => false, 'status' => $code, 'error' => 'Deepgram returned invalid JSON'];
    }

    if ($code < 200 || $code >= 300) {
        $msg = (string)($json['err_msg'] ?? $json['error']['message'] ?? ('Deepgram API error ' . $code));
        return ['ok' => false, 'status' => $code, 'error' => $msg];
    }

    $text = extract_deepgram_transcript($json);
    if ($text === '') {
        return ['ok' => false, 'status' => $code, 'error' => 'Deepgram returned empty transcript'];
    }

    return [
        'ok' => true,
        'provider' => 'deepgram',
        'model' => 'nova-3',
        'text' => $text,
    ];
}

function openai_transcribe(string $key, string $tmpName, array $audio): array {
    $modelCandidates = ['gpt-4o-mini-transcribe', 'whisper-1'];

    foreach ($modelCandidates as $model) {
        $ch = curl_init('https://api.openai.com/v1/audio/transcriptions');
        $postFields = [
            'model' => $model,
            'language' => 'en',
            'response_format' => 'json',
            'file' => new CURLFile(
                $tmpName,
                (string)($audio['type'] ?? 'audio/webm'),
                (string)($audio['name'] ?? 'recording.webm')
            ),
        ];

        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => [
                'Authorization: Bearer ' . $key,
            ],
            CURLOPT_POSTFIELDS => $postFields,
            CURLOPT_TIMEOUT => 120,
        ]);

        $body = curl_exec($ch);
        $error = curl_error($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($body === false) {
            continue;
        }

        $json = json_decode($body, true);
        if (!is_array($json)) {
            continue;
        }

        if ($code >= 200 && $code < 300) {
            $text = trim((string)($json['text'] ?? ''));
            if ($text !== '') {
                return [
                    'ok' => true,
                    'provider' => 'openai',
                    'model' => $model,
                    'text' => $text,
                ];
            }
        }

        $msg = (string)($json['error']['message'] ?? ($error ?: 'OpenAI transcription failed'));
        $lastError = ['status' => $code, 'error' => $msg, 'model' => $model];
    }

    return [
        'ok' => false,
        'status' => $lastError['status'] ?? 502,
        'error' => $lastError['error'] ?? 'OpenAI transcription request failed',
    ];
}

require_post();
require_client_token_if_configured();

if (!isset($_FILES['audio']) || !is_array($_FILES['audio'])) {
    send_json(['ok' => false, 'error' => 'Missing audio file'], 400);
}

$audio = $_FILES['audio'];
if (($audio['error'] ?? UPLOAD_ERR_OK) !== UPLOAD_ERR_OK) {
    send_json(['ok' => false, 'error' => 'Upload failed'], 400);
}

$tmpName = (string)($audio['tmp_name'] ?? '');
if ($tmpName === '' || !is_uploaded_file($tmpName)) {
    send_json(['ok' => false, 'error' => 'Invalid uploaded file'], 400);
}

$mime = trim((string)($audio['type'] ?? 'audio/webm'));
$deepgramKey = get_deepgram_api_key();
$openaiKey = get_openai_api_key();

if ($deepgramKey === '' && $openaiKey === '') {
    send_json([
        'ok' => false,
        'error' => 'No transcription API key configured',
        'hint' => 'Set DEEPGRAM_API_KEY or create /home/u420196963/.deepgram_api_key',
    ], 500);
}

$deepgramError = null;
if ($deepgramKey !== '') {
    $deepgramResult = deepgram_transcribe($deepgramKey, $tmpName, $mime);
    if (($deepgramResult['ok'] ?? false) === true) {
        send_json($deepgramResult);
    }
    $deepgramError = (string)($deepgramResult['error'] ?? 'Deepgram transcription failed');
}

if ($openaiKey !== '') {
    $openaiResult = openai_transcribe($openaiKey, $tmpName, $audio);
    if (($openaiResult['ok'] ?? false) === true) {
        if ($deepgramError !== null) {
            $openaiResult['fallbackReason'] = $deepgramError;
        }
        send_json($openaiResult);
    }

    send_json([
        'ok' => false,
        'error' => (string)($openaiResult['error'] ?? 'OpenAI transcription failed'),
        'fallbackReason' => $deepgramError,
    ], 502);
}

send_json([
    'ok' => false,
    'error' => $deepgramError ?: 'Transcription request failed',
], 502);
