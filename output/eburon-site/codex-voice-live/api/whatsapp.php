<?php

declare(strict_types=1);

require __DIR__ . '/common.php';

function send_twiml(string $message, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: text/xml; charset=utf-8');

    $safe = htmlspecialchars($message, ENT_XML1 | ENT_COMPAT, 'UTF-8');

    echo '<?xml version="1.0" encoding="UTF-8"?>';
    echo '<Response><Message>' . $safe . '</Message></Response>';
    exit;
}

function get_twilio_auth_token(): string {
    $candidates = [
        getenv('TWILIO_AUTH_TOKEN') ?: '',
        trim((string)@file_get_contents('/home/u420196963/.twilio_auth_token')),
        trim((string)@file_get_contents('/home/u420196963/.config/eburon/twilio_auth_token')),
    ];

    foreach ($candidates as $value) {
        if ($value !== '') {
            return $value;
        }
    }

    return '';
}

function get_ollama_base_url(): string {
    $candidates = [
        getenv('OLLAMA_OPENAI_BASE_URL') ?: '',
        getenv('OLLAMA_BASE_URL') ?: '',
        trim((string)@file_get_contents('/home/u420196963/.ollama_base_url')),
        trim((string)@file_get_contents('/home/u420196963/.config/eburon/ollama_base_url')),
    ];

    foreach ($candidates as $value) {
        if ($value !== '') {
            return rtrim($value, '/');
        }
    }

    return '';
}

function get_ollama_api_key(): string {
    $candidates = [
        getenv('OLLAMA_API_KEY') ?: '',
        trim((string)@file_get_contents('/home/u420196963/.ollama_api_key')),
        trim((string)@file_get_contents('/home/u420196963/.config/eburon/ollama_api_key')),
    ];

    foreach ($candidates as $value) {
        if ($value !== '') {
            return $value;
        }
    }

    return '';
}

function get_ollama_model(): string {
    $candidates = [
        getenv('OLLAMA_MODEL') ?: '',
        trim((string)@file_get_contents('/home/u420196963/.ollama_model')),
        trim((string)@file_get_contents('/home/u420196963/.config/eburon/ollama_model')),
    ];

    foreach ($candidates as $value) {
        if ($value !== '') {
            return $value;
        }
    }

    return 'eburon-pro:latest';
}

function current_request_url(): string {
    $proto = 'http';

    if (!empty($_SERVER['HTTP_X_FORWARDED_PROTO'])) {
        $proto = strtolower((string)$_SERVER['HTTP_X_FORWARDED_PROTO']);
    } elseif (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        $proto = 'https';
    }

    $host = (string)($_SERVER['HTTP_HOST'] ?? '');
    $uri = (string)($_SERVER['REQUEST_URI'] ?? '/');

    return $proto . '://' . $host . $uri;
}

function verify_twilio_signature_if_configured(): void {
    $token = get_twilio_auth_token();
    if ($token === '') {
        return;
    }

    $provided = trim((string)($_SERVER['HTTP_X_TWILIO_SIGNATURE'] ?? ''));
    if ($provided === '') {
        send_twiml('Unauthorized', 401);
    }

    $params = $_POST;
    ksort($params, SORT_STRING);

    $data = current_request_url();
    foreach ($params as $key => $value) {
        if (is_array($value)) {
            continue;
        }
        $data .= (string)$key . (string)$value;
    }

    $expected = base64_encode(hash_hmac('sha1', $data, $token, true));

    if (!hash_equals($expected, $provided)) {
        send_twiml('Unauthorized', 401);
    }
}

function parse_codex_command(string $body): array {
    $body = trim($body);
    if ($body === '') {
        return [false, ''];
    }

    if (!preg_match('/^\/codex(?:\s+(.*))?$/is', $body, $match)) {
        return [false, ''];
    }

    return [true, trim((string)($match[1] ?? ''))];
}

function extract_chat_completion_text(array $response): string {
    $choices = $response['choices'] ?? null;
    if (!is_array($choices) || !isset($choices[0]) || !is_array($choices[0])) {
        return '';
    }

    $message = $choices[0]['message'] ?? null;
    if (!is_array($message)) {
        return '';
    }

    $content = $message['content'] ?? '';
    if (is_string($content)) {
        return trim($content);
    }

    if (is_array($content)) {
        $parts = [];
        foreach ($content as $item) {
            if (!is_array($item)) {
                continue;
            }
            if (isset($item['text']) && is_string($item['text'])) {
                $parts[] = $item['text'];
            }
        }
        return trim(implode("\n", $parts));
    }

    return '';
}

function ollama_headers(string $apiKey): array {
    $headers = ['Content-Type: application/json'];
    if ($apiKey !== '') {
        $headers[] = 'Authorization: Bearer ' . $apiKey;
    }
    return $headers;
}

function reply_with_ollama(string $baseUrl, string $apiKey, string $model, string $input): array {
    $payload = [
        'model' => $model,
        'messages' => [
            [
                'role' => 'system',
                'content' => 'You are OpenClaw Codex on WhatsApp. Reply clearly and concisely. Keep messages short for chat. Light humor is allowed when natural.',
            ],
            [
                'role' => 'user',
                'content' => $input,
            ],
        ],
        'temperature' => 0.35,
        'max_tokens' => 500,
    ];

    $result = curl_json($baseUrl . '/v1/chat/completions', ollama_headers($apiKey), $payload);
    if (!$result['ok']) {
        return [
            'ok' => false,
            'error' => (string)($result['error'] ?? 'Ollama response failed'),
        ];
    }

    $reply = extract_chat_completion_text((array)$result['data']);
    if ($reply === '') {
        return [
            'ok' => false,
            'error' => 'Ollama returned empty reply',
        ];
    }

    return [
        'ok' => true,
        'reply' => $reply,
    ];
}

function clamp_reply(string $reply): string {
    $reply = trim($reply);
    if ($reply === '') {
        $reply = 'No response text returned by Codex.';
    }

    if (mb_strlen($reply) > 1400) {
        $reply = mb_substr($reply, 0, 1397) . '...';
    }

    return $reply;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    send_twiml('Send /codex followed by your message.');
}

verify_twilio_signature_if_configured();

$incomingBody = trim((string)($_POST['Body'] ?? ''));
[$isCodexCommand, $prompt] = parse_codex_command($incomingBody);

if (!$isCodexCommand) {
    send_twiml('Use /codex <message> to talk to Codex.');
}

if ($prompt === '') {
    send_twiml('Usage: /codex <your message>');
}

if (mb_strlen($prompt) > 5000) {
    send_twiml('Message too long. Keep it under 5000 characters.');
}

$from = trim((string)($_POST['From'] ?? 'unknown'));
$input = "Sender: {$from}\nMessage: {$prompt}";

$key = get_openai_api_key();
$model = getenv('OPENAI_CODEX_MODEL') ?: 'gpt-5-codex';
$ollamaBaseUrl = get_ollama_base_url();
$ollamaKey = get_ollama_api_key();
$ollamaModel = get_ollama_model();

if ($key !== '') {
    $payload = [
        'model' => $model,
        'input' => [
            [
                'role' => 'system',
                'content' => 'You are OpenClaw Codex on WhatsApp. Reply clearly and concisely. Keep messages short for chat. Light humor is allowed when natural.',
            ],
            [
                'role' => 'user',
                'content' => $input,
            ],
        ],
        'max_output_tokens' => 500,
    ];

    $result = curl_json(
        'https://api.openai.com/v1/responses',
        [
            'Authorization: Bearer ' . $key,
            'Content-Type: application/json',
        ],
        $payload
    );

    if ($result['ok']) {
        $reply = clamp_reply(extract_output_text((array)$result['data']));
        send_twiml($reply);
    }

    if ($ollamaBaseUrl !== '') {
        $fallback = reply_with_ollama($ollamaBaseUrl, $ollamaKey, $ollamaModel, $input);
        if (($fallback['ok'] ?? false) === true) {
            send_twiml(clamp_reply((string)($fallback['reply'] ?? '')));
        }
    }

    $error = trim((string)($result['error'] ?? 'Codex request failed'));
    send_twiml('Codex API error: ' . $error);
}

if ($ollamaBaseUrl === '') {
    send_twiml('OpenClaw is not configured: set OpenAI key or Ollama base URL on server.');
}

$ollama = reply_with_ollama($ollamaBaseUrl, $ollamaKey, $ollamaModel, $input);
if (($ollama['ok'] ?? false) === true) {
    send_twiml(clamp_reply((string)($ollama['reply'] ?? '')));
}

send_twiml('Codex API error: ' . (string)($ollama['error'] ?? 'Ollama request failed'));
