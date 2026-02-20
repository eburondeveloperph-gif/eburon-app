<?php

declare(strict_types=1);

require __DIR__ . '/common.php';

function first_non_empty_health(array $values): string {
    foreach ($values as $value) {
        $text = trim((string)$value);
        if ($text !== '') {
            return $text;
        }
    }

    return '';
}

function get_ollama_base_url_health(): string {
    $base = first_non_empty_health([
        getenv('OLLAMA_OPENAI_BASE_URL') ?: '',
        getenv('OLLAMA_BASE_URL') ?: '',
        @file_get_contents('/home/u420196963/.ollama_base_url'),
        @file_get_contents('/home/u420196963/.config/eburon/ollama_base_url'),
    ]);

    return rtrim($base, '/');
}

function ping_ollama(string $baseUrl): array {
    if ($baseUrl === '') {
        return ['ok' => false, 'error' => 'Ollama base URL not configured'];
    }

    $ch = curl_init($baseUrl . '/v1/models');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 12,
    ]);

    $body = curl_exec($ch);
    $error = curl_error($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($body === false) {
        return ['ok' => false, 'error' => $error ?: 'Ollama health request failed'];
    }

    if ($status >= 200 && $status < 300) {
        return ['ok' => true];
    }

    return ['ok' => false, 'error' => 'Ollama returned HTTP ' . $status];
}

function get_deepgram_api_key_health(): string {
    return first_non_empty_health([
        getenv('DEEPGRAM_API_KEY') ?: '',
        @file_get_contents('/home/u420196963/.deepgram_api_key'),
        @file_get_contents('/home/u420196963/.config/eburon/deepgram_api_key'),
    ]);
}

function get_codex_bridge_url_health(): string {
    $url = first_non_empty_health([
        getenv('CODEX_BRIDGE_URL') ?: '',
        @file_get_contents('/home/u420196963/.codex_bridge_url'),
        @file_get_contents('/home/u420196963/.config/eburon/codex_bridge_url'),
    ]);

    return rtrim($url, '/');
}

function get_codex_bridge_token_health(): string {
    return first_non_empty_health([
        getenv('CODEX_BRIDGE_TOKEN') ?: '',
        @file_get_contents('/home/u420196963/.codex_bridge_token'),
        @file_get_contents('/home/u420196963/.config/eburon/codex_bridge_token'),
    ]);
}

function parse_boolish_health(string $value, bool $defaultValue = false): bool {
    $normalized = strtolower(trim($value));
    if ($normalized === '') {
        return $defaultValue;
    }

    if (in_array($normalized, ['1', 'true', 'yes', 'on', 'required'], true)) {
        return true;
    }

    if (in_array($normalized, ['0', 'false', 'no', 'off', 'disabled'], true)) {
        return false;
    }

    return $defaultValue;
}

function is_codex_bridge_required_health(string $bridgeUrl): bool {
    $raw = first_non_empty_health([
        getenv('CODEX_BRIDGE_REQUIRED') ?: '',
        @file_get_contents('/home/u420196963/.codex_bridge_required'),
        @file_get_contents('/home/u420196963/.config/eburon/codex_bridge_required'),
    ]);

    $defaultRequired = $bridgeUrl !== '';
    return parse_boolish_health($raw, $defaultRequired);
}

function normalize_codex_bridge_health_url(string $baseUrl): string {
    $trimmed = rtrim(trim($baseUrl), '/');
    if ($trimmed === '') {
        return '';
    }

    if (str_ends_with($trimmed, '/v1/codex/run')) {
        return substr($trimmed, 0, -strlen('/v1/codex/run')) . '/health';
    }

    if (str_ends_with($trimmed, '/health')) {
        return $trimmed;
    }

    return $trimmed . '/health';
}

function ping_codex_bridge(string $baseUrl, string $token): array {
    $url = normalize_codex_bridge_health_url($baseUrl);
    if ($url === '') {
        return ['ok' => false, 'error' => 'Codex bridge URL not configured'];
    }

    $headers = [];
    if ($token !== '') {
        $headers[] = 'X-Bridge-Token: ' . $token;
    }

    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 8,
        CURLOPT_HTTPHEADER => $headers,
    ]);

    $body = curl_exec($ch);
    $error = curl_error($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($body === false) {
        return ['ok' => false, 'error' => $error ?: 'Bridge health request failed'];
    }

    $json = json_decode($body, true);
    if ($status >= 200 && $status < 300 && is_array($json) && ($json['ok'] ?? false)) {
        return [
            'ok' => true,
            'status' => $status,
            'data' => $json,
        ];
    }

    if (is_array($json) && isset($json['error'])) {
        return [
            'ok' => false,
            'error' => (string)$json['error'],
            'status' => $status,
            'data' => $json,
        ];
    }

    return [
        'ok' => false,
        'error' => 'Bridge returned HTTP ' . $status,
        'status' => $status,
    ];
}

function get_codex_bin_health(): string {
    $configured = first_non_empty_health([
        getenv('CODEX_BIN') ?: '',
        @file_get_contents('/home/u420196963/.codex_bin'),
    ]);

    $candidates = [];
    if ($configured !== '') {
        $candidates[] = $configured;
    }

    $candidates = array_merge($candidates, [
        '/home/u420196963/.local/bin/codex',
        '/usr/local/bin/codex',
        '/usr/bin/codex',
    ]);

    foreach ($candidates as $candidate) {
        $value = trim((string)$candidate);
        if ($value === '') {
            continue;
        }

        if (is_executable($value)) {
            return $value;
        }
    }

    return '';
}

function get_codex_version_health(string $codexBin): string {
    if ($codexBin === '') {
        return '';
    }

    $descriptorSpec = [
        0 => ['pipe', 'r'],
        1 => ['pipe', 'w'],
        2 => ['pipe', 'w'],
    ];

    $process = @proc_open([$codexBin, '--version'], $descriptorSpec, $pipes, '/home/u420196963');
    if (!is_resource($process)) {
        return '';
    }

    fclose($pipes[0]);
    stream_set_timeout($pipes[1], 3);
    stream_set_timeout($pipes[2], 3);

    $stdout = trim((string)stream_get_contents($pipes[1]));
    $stderr = trim((string)stream_get_contents($pipes[2]));
    fclose($pipes[1]);
    fclose($pipes[2]);

    $exitCode = @proc_close($process);
    if ($exitCode !== 0) {
        return '';
    }

    return $stdout !== '' ? $stdout : $stderr;
}

function has_codex_auth_token_health(): bool {
    $path = '/home/u420196963/.codex/auth.json';
    return is_file($path) && (int)@filesize($path) > 20;
}

require_client_token_if_configured();

$openaiKey = get_openai_api_key();
$ollamaBaseUrl = get_ollama_base_url_health();
$ollamaPing = ping_ollama($ollamaBaseUrl);
$deepgramKey = get_deepgram_api_key_health();
$codexBin = get_codex_bin_health();
$codexVersion = get_codex_version_health($codexBin);
$codexAuth = has_codex_auth_token_health();

$codexBridgeUrl = get_codex_bridge_url_health();
$codexBridgeToken = get_codex_bridge_token_health();
$codexBridgePing = ping_codex_bridge($codexBridgeUrl, $codexBridgeToken);
$codexBridgeRequired = is_codex_bridge_required_health($codexBridgeUrl);

$transcriptionProviders = [];
if ($deepgramKey !== '') {
    $transcriptionProviders[] = 'deepgram';
}
if ($openaiKey !== '') {
    $transcriptionProviders[] = 'openai';
}
$transcriptionConfigured = !empty($transcriptionProviders);

$ollamaBridgeReady = $ollamaBaseUrl !== '' && (bool)($ollamaPing['ok'] ?? false);
$codexInstalled = $codexBin !== '';
$localCodexReady = $codexInstalled && ($ollamaBridgeReady || $openaiKey !== '' || $codexAuth);
$remoteCodexReady = $codexBridgeUrl !== '' && (bool)($codexBridgePing['ok'] ?? false);
$codexReady = $codexBridgeRequired ? $remoteCodexReady : ($remoteCodexReady || $localCodexReady);
$activeBackend = 'none';
if ($remoteCodexReady) {
    $activeBackend = 'codex-bridge';
} elseif (!$codexBridgeRequired && $localCodexReady) {
    $activeBackend = 'codex-cli';
}

if (!$codexReady) {
    send_json([
        'ok' => false,
        'error' => 'Codex direct backend is not ready',
        'hint' => 'Configure CODEX_BRIDGE_URL or local Codex CLI auth/Ollama bridge',
        'activeBackend' => 'none',
        'codexInstalled' => $codexInstalled,
        'codexBin' => $codexBin,
        'codexVersion' => $codexVersion,
        'codexAuthConfigured' => $codexAuth,
        'openaiConfigured' => $openaiKey !== '',
        'ollamaConfigured' => $ollamaBaseUrl !== '',
        'ollamaReachable' => (bool)($ollamaPing['ok'] ?? false),
        'ollamaError' => (string)($ollamaPing['error'] ?? ''),
        'codexBridgeConfigured' => $codexBridgeUrl !== '',
        'codexBridgeReachable' => (bool)($codexBridgePing['ok'] ?? false),
        'codexBridgeRequired' => $codexBridgeRequired,
        'codexBridgeError' => (string)($codexBridgePing['error'] ?? ''),
        'transcriptionConfigured' => $transcriptionConfigured,
        'transcriptionProviders' => $transcriptionProviders,
    ], 500);
}

send_json([
    'ok' => true,
    'service' => 'codex-voice',
    'activeBackend' => $activeBackend,
    'codexInstalled' => $codexInstalled,
    'codexBin' => $codexBin,
    'codexVersion' => $codexVersion,
    'codexAuthConfigured' => $codexAuth,
    'openaiConfigured' => $openaiKey !== '',
    'ollamaConfigured' => $ollamaBaseUrl !== '',
    'ollamaReachable' => (bool)($ollamaPing['ok'] ?? false),
    'codexBridgeConfigured' => $codexBridgeUrl !== '',
    'codexBridgeReachable' => (bool)($codexBridgePing['ok'] ?? false),
    'codexBridgeRequired' => $codexBridgeRequired,
    'codexBridgeError' => (string)($codexBridgePing['error'] ?? ''),
    'transcriptionConfigured' => $transcriptionConfigured,
    'transcriptionProviders' => $transcriptionProviders,
]);
