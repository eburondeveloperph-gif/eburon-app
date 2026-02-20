<?php

declare(strict_types=1);

function send_json(array $payload, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function get_openai_api_key(): string {
    $candidates = [
        getenv('OPENAI_API_KEY') ?: '',
        trim((string)@file_get_contents('/home/u420196963/.openai_api_key')),
        trim((string)@file_get_contents('/home/u420196963/.config/eburon/openai_api_key')),
    ];

    foreach ($candidates as $value) {
        if ($value !== '' && str_starts_with($value, 'sk-')) {
            return $value;
        }
    }

    return '';
}

function require_post(): void {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
        send_json(['ok' => false, 'error' => 'Method not allowed'], 405);
    }
}

function require_client_token_if_configured(): void {
    $required = getenv('CODEX_VOICE_CLIENT_TOKEN') ?: trim((string)@file_get_contents('/home/u420196963/.codex_voice_token'));
    if ($required === '') {
        return;
    }

    $provided = $_SERVER['HTTP_X_CLIENT_TOKEN'] ?? '';
    if (!hash_equals($required, $provided)) {
        send_json(['ok' => false, 'error' => 'Unauthorized'], 401);
    }
}

function curl_json(string $url, array $headers, array $payload): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_POSTFIELDS => json_encode($payload),
        CURLOPT_TIMEOUT => 90,
    ]);

    $body = curl_exec($ch);
    $error = curl_error($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($body === false) {
        return ['ok' => false, 'status' => 0, 'error' => $error ?: 'cURL request failed'];
    }

    $json = json_decode($body, true);
    if (!is_array($json)) {
        return ['ok' => false, 'status' => $code, 'error' => 'Invalid JSON response from API'];
    }

    if ($code < 200 || $code >= 300) {
        $msg = $json['error']['message'] ?? ('API error ' . $code);
        return ['ok' => false, 'status' => $code, 'error' => (string)$msg, 'raw' => $json];
    }

    return ['ok' => true, 'status' => $code, 'data' => $json];
}

function extract_output_text(array $response): string {
    if (!empty($response['output_text']) && is_string($response['output_text'])) {
        return trim($response['output_text']);
    }

    if (!empty($response['output']) && is_array($response['output'])) {
        $parts = [];
        foreach ($response['output'] as $item) {
            if (!is_array($item)) {
                continue;
            }
            $content = $item['content'] ?? null;
            if (!is_array($content)) {
                continue;
            }
            foreach ($content as $chunk) {
                if (!is_array($chunk)) {
                    continue;
                }
                if (($chunk['type'] ?? '') === 'output_text' && isset($chunk['text']) && is_string($chunk['text'])) {
                    $parts[] = $chunk['text'];
                }
            }
        }
        return trim(implode("\n", $parts));
    }

    return '';
}
