<?php

declare(strict_types=1);

require __DIR__ . '/common.php';

function first_non_empty(array $values): string {
    foreach ($values as $value) {
        $text = trim((string)$value);
        if ($text !== '') {
            return $text;
        }
    }

    return '';
}

function get_ollama_base_url(): string {
    $base = first_non_empty([
        getenv('OLLAMA_OPENAI_BASE_URL') ?: '',
        getenv('OLLAMA_BASE_URL') ?: '',
        @file_get_contents('/home/u420196963/.ollama_base_url'),
        @file_get_contents('/home/u420196963/.config/eburon/ollama_base_url'),
    ]);

    return rtrim($base, '/');
}

function get_ollama_api_key(): string {
    return first_non_empty([
        getenv('OLLAMA_API_KEY') ?: '',
        @file_get_contents('/home/u420196963/.ollama_api_key'),
        @file_get_contents('/home/u420196963/.config/eburon/ollama_api_key'),
    ]);
}

function get_ollama_model(): string {
    $model = first_non_empty([
        getenv('OLLAMA_MODEL') ?: '',
        @file_get_contents('/home/u420196963/.ollama_model'),
        @file_get_contents('/home/u420196963/.config/eburon/ollama_model'),
    ]);

    return $model !== '' ? $model : 'gpt-oss:20b';
}

function get_codex_workspace(): string {
    $workspace = first_non_empty([
        getenv('CODEX_WORKSPACE') ?: '',
        @file_get_contents('/home/u420196963/.codex_workspace'),
        '/home/u420196963/domains/eburon.ai/public_html',
    ]);

    if ($workspace !== '' && is_dir($workspace)) {
        return $workspace;
    }

    return '/home/u420196963';
}

function get_codex_bridge_url(): string {
    $url = first_non_empty([
        getenv('CODEX_BRIDGE_URL') ?: '',
        @file_get_contents('/home/u420196963/.codex_bridge_url'),
        @file_get_contents('/home/u420196963/.config/eburon/codex_bridge_url'),
    ]);

    return rtrim($url, '/');
}

function get_codex_bridge_token(): string {
    return first_non_empty([
        getenv('CODEX_BRIDGE_TOKEN') ?: '',
        @file_get_contents('/home/u420196963/.codex_bridge_token'),
        @file_get_contents('/home/u420196963/.config/eburon/codex_bridge_token'),
    ]);
}

function get_codex_bridge_workspace(): string {
    return first_non_empty([
        getenv('CODEX_BRIDGE_WORKSPACE') ?: '',
        @file_get_contents('/home/u420196963/.codex_bridge_workspace'),
        @file_get_contents('/home/u420196963/.config/eburon/codex_bridge_workspace'),
    ]);
}

function parse_boolish(string $value, bool $defaultValue = false): bool {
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

function is_codex_bridge_required(string $bridgeUrl): bool {
    $raw = first_non_empty([
        getenv('CODEX_BRIDGE_REQUIRED') ?: '',
        @file_get_contents('/home/u420196963/.codex_bridge_required'),
        @file_get_contents('/home/u420196963/.config/eburon/codex_bridge_required'),
    ]);

    $defaultRequired = $bridgeUrl !== '';
    return parse_boolish($raw, $defaultRequired);
}

function is_brain_rewrite_enabled(bool $bridgeRequired): bool {
    $raw = first_non_empty([
        getenv('CODEX_BRAIN_REWRITE') ?: '',
        @file_get_contents('/home/u420196963/.codex_brain_rewrite'),
        @file_get_contents('/home/u420196963/.config/eburon/codex_brain_rewrite'),
    ]);

    $defaultEnabled = !$bridgeRequired;
    return parse_boolish($raw, $defaultEnabled);
}

function normalize_codex_bridge_run_url(string $baseUrl): string {
    $trimmed = rtrim(trim($baseUrl), '/');
    if ($trimmed === '') {
        return '';
    }

    if (str_ends_with($trimmed, '/v1/codex/run')) {
        return $trimmed;
    }

    return $trimmed . '/v1/codex/run';
}

function run_codex_bridge(string $baseUrl, string $token, array $payload, int $timeoutSeconds = 60): array {
    $url = normalize_codex_bridge_run_url($baseUrl);
    if ($url === '') {
        return ['ok' => false, 'error' => 'Codex bridge URL is empty'];
    }

    $headers = ['Content-Type: application/json'];
    if ($token !== '') {
        $headers[] = 'X-Bridge-Token: ' . $token;
    }

    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        CURLOPT_TIMEOUT => max(10, $timeoutSeconds),
    ]);

    $body = curl_exec($ch);
    $error = curl_error($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($body === false) {
        return [
            'ok' => false,
            'status' => 0,
            'error' => $error !== '' ? $error : 'Failed to call Codex bridge',
        ];
    }

    $json = json_decode($body, true);
    if (!is_array($json)) {
        return [
            'ok' => false,
            'status' => $status,
            'error' => 'Codex bridge returned non-JSON response',
        ];
    }

    if ($status < 200 || $status >= 300) {
        return [
            'ok' => false,
            'status' => $status,
            'error' => (string)($json['error'] ?? ('Codex bridge request failed: HTTP ' . $status)),
            'data' => $json,
        ];
    }

    if (!($json['ok'] ?? false)) {
        return [
            'ok' => false,
            'status' => $status,
            'error' => (string)($json['error'] ?? 'Codex bridge returned failure'),
            'data' => $json,
        ];
    }

    return [
        'ok' => true,
        'status' => $status,
        'data' => $json,
    ];
}

function get_codex_bin(): string {
    $configured = first_non_empty([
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

function has_codex_auth_token(): bool {
    $path = '/home/u420196963/.codex/auth.json';
    return is_file($path) && (int)@filesize($path) > 20;
}

function normalize_ollama_v1_url(string $baseUrl): string {
    $trimmed = rtrim(trim($baseUrl), '/');
    if ($trimmed === '') {
        return '';
    }

    if (str_ends_with($trimmed, '/v1')) {
        return $trimmed;
    }

    return $trimmed . '/v1';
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

function humanize_with_ollama(string $baseUrl, string $apiKey, string $model, string $rawText): array {
    if ($baseUrl === '') {
        return ['ok' => false, 'error' => 'Ollama base URL not configured'];
    }

    $payload = [
        'model' => $model,
        'messages' => [
            [
                'role' => 'system',
                'content' => 'Rewrite the user message into a clear, natural, human-like command for a coding assistant. Preserve exact intent. Return only the rewritten command.',
            ],
            [
                'role' => 'user',
                'content' => $rawText,
            ],
        ],
        'temperature' => 0.3,
        'max_tokens' => 220,
    ];

    $result = curl_json(normalize_ollama_v1_url($baseUrl) . '/chat/completions', ollama_headers($apiKey), $payload);
    if (!$result['ok']) {
        return [
            'ok' => false,
            'error' => (string)($result['error'] ?? 'Ollama rewrite failed'),
        ];
    }

    $text = extract_chat_completion_text((array)$result['data']);
    if ($text === '') {
        return [
            'ok' => false,
            'error' => 'Ollama rewrite returned empty text',
        ];
    }

    return [
        'ok' => true,
        'text' => $text,
        'model' => $model,
    ];
}

function append_codex_line(string $line, array &$events, array &$assistantParts, array &$errors, ?array &$usage, ?string &$threadId): void {
    $trimmed = trim($line);
    if ($trimmed === '') {
        return;
    }

    $decoded = json_decode($trimmed, true);
    if (!is_array($decoded) || !isset($decoded['type'])) {
        if (stripos($trimmed, 'error') !== false) {
            $errors[] = $trimmed;
        }
        return;
    }

    $type = (string)$decoded['type'];
    $events[] = $type;
    if (count($events) > 120) {
        array_shift($events);
    }

    if ($type === 'thread.started' && isset($decoded['thread_id'])) {
        $threadId = (string)$decoded['thread_id'];
        return;
    }

    if ($type === 'turn.completed' && isset($decoded['usage']) && is_array($decoded['usage'])) {
        $usage = $decoded['usage'];
        return;
    }

    if ($type === 'error') {
        $errors[] = (string)($decoded['message'] ?? 'Codex reported an error');
        return;
    }

    if ($type === 'turn.failed') {
        $turnError = $decoded['error']['message'] ?? 'Codex turn failed';
        $errors[] = (string)$turnError;
        return;
    }

    if ($type !== 'item.completed') {
        return;
    }

    $item = $decoded['item'] ?? null;
    if (!is_array($item)) {
        return;
    }

    $itemType = (string)($item['type'] ?? '');
    if ($itemType === 'agent_message') {
        $text = trim((string)($item['text'] ?? ''));
        if ($text !== '') {
            $assistantParts[] = $text;
        }
        return;
    }

    if ($itemType === 'error') {
        $message = trim((string)($item['message'] ?? 'Codex item error'));
        if ($message !== '') {
            $errors[] = $message;
        }
    }
}

function run_codex_cli(array $command, string $workspace, array $extraEnv, int $timeoutSeconds = 70): array {
    $descriptorSpec = [
        0 => ['pipe', 'r'],
        1 => ['pipe', 'w'],
        2 => ['pipe', 'w'],
    ];

    $env = array_merge($_ENV, $extraEnv);
    $pathPrefix = '/home/u420196963/.local/bin';
    $existingPath = (string)($env['PATH'] ?? getenv('PATH') ?: '/usr/local/bin:/usr/bin:/bin');
    if (!str_contains($existingPath, $pathPrefix)) {
        $env['PATH'] = $pathPrefix . ':' . $existingPath;
    }

    $process = @proc_open(
        $command,
        $descriptorSpec,
        $pipes,
        $workspace,
        $env,
        ['bypass_shell' => true]
    );

    if (!is_resource($process)) {
        return [
            'ok' => false,
            'error' => 'Failed to start Codex process',
            'events' => [],
            'usage' => null,
            'threadId' => null,
            'exitCode' => null,
        ];
    }

    fclose($pipes[0]);
    stream_set_blocking($pipes[1], false);
    stream_set_blocking($pipes[2], false);

    $stdoutBuffer = '';
    $stderrBuffer = '';
    $events = [];
    $assistantParts = [];
    $errors = [];
    $usage = null;
    $threadId = null;
    $timedOut = false;

    $startedAt = microtime(true);

    while (true) {
        $status = proc_get_status($process);
        $running = (bool)($status['running'] ?? false);

        $read = [];
        if (!feof($pipes[1])) {
            $read[] = $pipes[1];
        }
        if (!feof($pipes[2])) {
            $read[] = $pipes[2];
        }

        if (!empty($read)) {
            $write = null;
            $except = null;
            @stream_select($read, $write, $except, 0, 200000);

            foreach ($read as $stream) {
                $chunk = (string)fread($stream, 8192);
                if ($chunk === '') {
                    continue;
                }

                if ($stream === $pipes[1]) {
                    $stdoutBuffer .= $chunk;
                } else {
                    $stderrBuffer .= $chunk;
                }
            }

            while (($newlinePos = strpos($stdoutBuffer, "\n")) !== false) {
                $line = substr($stdoutBuffer, 0, $newlinePos);
                $stdoutBuffer = substr($stdoutBuffer, $newlinePos + 1);
                append_codex_line($line, $events, $assistantParts, $errors, $usage, $threadId);
            }
        }

        if (!$running) {
            break;
        }

        if ((microtime(true) - $startedAt) > $timeoutSeconds) {
            $timedOut = true;
            @proc_terminate($process, 9);
            break;
        }
    }

    if (trim($stdoutBuffer) !== '') {
        append_codex_line($stdoutBuffer, $events, $assistantParts, $errors, $usage, $threadId);
    }

    $stderrTail = trim($stderrBuffer);
    if ($stderrTail !== '') {
        $errors[] = $stderrTail;
    }

    fclose($pipes[1]);
    fclose($pipes[2]);

    if ($timedOut) {
        @proc_terminate($process, 9);
        return [
            'ok' => false,
            'error' => 'Codex request timed out',
            'events' => $events,
            'usage' => $usage,
            'threadId' => $threadId,
            'exitCode' => null,
        ];
    }

    $exitCode = @proc_close($process);

    $reply = trim(implode("\n\n", $assistantParts));
    if ($reply === '') {
        $error = $errors[0] ?? 'Codex finished without a message';
        return [
            'ok' => false,
            'error' => $error,
            'events' => $events,
            'usage' => $usage,
            'threadId' => $threadId,
            'exitCode' => $exitCode,
        ];
    }

    return [
        'ok' => true,
        'reply' => $reply,
        'events' => $events,
        'usage' => $usage,
        'threadId' => $threadId,
        'exitCode' => $exitCode,
    ];
}

require_post();
require_client_token_if_configured();
@ini_set('max_execution_time', '75');
if (function_exists('set_time_limit')) {
    @set_time_limit(75);
}

$raw = file_get_contents('php://input');
$data = json_decode((string)$raw, true);
if (!is_array($data)) {
    send_json(['ok' => false, 'error' => 'Invalid JSON body'], 400);
}

$text = trim((string)($data['text'] ?? ''));
if ($text === '') {
    send_json(['ok' => false, 'error' => 'Missing text'], 400);
}

if (mb_strlen($text) > 8000) {
    send_json(['ok' => false, 'error' => 'Text too long'], 413);
}

$workspace = get_codex_workspace();
$ollamaBaseUrl = get_ollama_base_url();
$ollamaApiKey = get_ollama_api_key();
$ollamaModel = get_ollama_model();
$bridgeUrl = get_codex_bridge_url();
$bridgeToken = get_codex_bridge_token();
$bridgeRequired = is_codex_bridge_required($bridgeUrl);
$brainRewriteEnabled = is_brain_rewrite_enabled($bridgeRequired);

$brainProvider = 'none';
$brainModel = null;
$brainError = null;
$finalPrompt = $text;

if ($brainRewriteEnabled && $ollamaBaseUrl !== '') {
    $brain = humanize_with_ollama($ollamaBaseUrl, $ollamaApiKey, $ollamaModel, $text);
    if (($brain['ok'] ?? false) === true) {
        $candidate = trim((string)($brain['text'] ?? ''));
        if ($candidate !== '') {
            $finalPrompt = $candidate;
            $brainProvider = 'ollama';
            $brainModel = $ollamaModel;
        } else {
            $brainError = 'Ollama rewrite returned empty text';
        }
    } else {
        $brainError = (string)($brain['error'] ?? 'Ollama rewrite failed');
    }
}

$bridgeAttemptError = null;

if ($bridgeUrl !== '') {
    $bridgeWorkspace = get_codex_bridge_workspace();
    $bridgePayload = [
        'prompt' => $finalPrompt,
        'timeoutSec' => 55,
        'meta' => [
            'source' => 'eburon-codex-voice',
            'requestedAt' => gmdate('c'),
        ],
    ];
    if ($bridgeWorkspace !== '') {
        $bridgePayload['workspace'] = $bridgeWorkspace;
    }

    $bridgeResult = run_codex_bridge($bridgeUrl, $bridgeToken, $bridgePayload, 60);
    if (($bridgeResult['ok'] ?? false) === true) {
        $bridgeData = (array)($bridgeResult['data'] ?? []);
        $reply = trim((string)($bridgeData['reply'] ?? ''));

        if ($reply !== '') {
            send_json([
                'ok' => true,
                'provider' => 'codex-bridge',
                'model' => (string)($bridgeData['model'] ?? ''),
                'responseId' => $bridgeData['responseId'] ?? null,
                'reply' => $reply,
                'brainProvider' => $brainProvider,
                'brainModel' => $brainModel,
                'brainUsed' => $brainProvider === 'ollama',
                'brainError' => $brainError,
                'brainRewriteEnabled' => $brainRewriteEnabled,
                'finalPrompt' => $finalPrompt,
                'bridgeProvider' => 'remote-bridge',
                'bridgeRequired' => $bridgeRequired,
                'codex' => [
                    'threadId' => $bridgeData['threadId'] ?? ($bridgeData['codex']['threadId'] ?? null),
                    'events' => $bridgeData['events'] ?? ($bridgeData['codex']['events'] ?? []),
                    'usage' => $bridgeData['usage'] ?? ($bridgeData['codex']['usage'] ?? null),
                    'exitCode' => $bridgeData['exitCode'] ?? ($bridgeData['codex']['exitCode'] ?? null),
                ],
            ]);
        }

        $bridgeAttemptError = 'Codex bridge returned empty reply';
    } else {
        $bridgeAttemptError = (string)($bridgeResult['error'] ?? 'Codex bridge failed');
    }
}

if ($bridgeRequired && $bridgeUrl === '') {
    send_json([
        'ok' => false,
        'error' => 'Codex bridge is required but not configured',
        'hint' => 'Set CODEX_BRIDGE_URL or /home/u420196963/.codex_bridge_url',
        'bridgeRequired' => true,
    ], 500);
}

if ($bridgeRequired && $bridgeAttemptError !== null) {
    send_json([
        'ok' => false,
        'error' => 'Codex bridge is required and unreachable',
        'hint' => 'Fix bridge health at CODEX_BRIDGE_URL; local fallback is disabled in required mode',
        'bridgeRequired' => true,
        'bridgeAttemptError' => $bridgeAttemptError,
        'brainProvider' => $brainProvider,
        'brainModel' => $brainModel,
        'brainUsed' => $brainProvider === 'ollama',
        'brainError' => $brainError,
        'brainRewriteEnabled' => $brainRewriteEnabled,
        'finalPrompt' => $finalPrompt,
    ], 502);
}

$codexBin = get_codex_bin();
if ($codexBin === '') {
    send_json([
        'ok' => false,
        'error' => 'Codex CLI is not installed on server',
        'hint' => 'Install Codex binary and set CODEX_BIN or /home/u420196963/.codex_bin',
        'bridgeRequired' => $bridgeRequired,
        'bridgeAttemptError' => $bridgeAttemptError,
    ], 500);
}

$openaiKey = get_openai_api_key();
$openaiModel = getenv('OPENAI_CODEX_MODEL') ?: 'gpt-5-codex';

$command = [
    $codexBin,
    'exec',
    '--json',
    '--ephemeral',
    '--skip-git-repo-check',
    '-C',
    $workspace,
];

$executionPath = 'none';
$extraEnv = [];

if ($openaiKey !== '' || has_codex_auth_token()) {
    $executionPath = 'openai-auth';
    $command[] = '-m';
    $command[] = $openaiModel;
    if ($openaiKey !== '') {
        $extraEnv['OPENAI_API_KEY'] = $openaiKey;
    }
} elseif ($ollamaBaseUrl !== '') {
    $executionPath = 'ollama';
    $bridgeUrlV1 = normalize_ollama_v1_url($ollamaBaseUrl);

    $providerToml = 'model_providers.ollama_bridge={name="Ollama Bridge",base_url="' . $bridgeUrlV1 . '",requires_openai_auth=false';
    if ($ollamaApiKey !== '') {
        $providerToml .= ',env_key="CODEX_OLLAMA_API_KEY"';
        $extraEnv['CODEX_OLLAMA_API_KEY'] = $ollamaApiKey;
    }
    $providerToml .= '}';

    $command[] = '-m';
    $command[] = $ollamaModel;
    $command[] = '-c';
    $command[] = 'model_provider="ollama_bridge"';
    $command[] = '-c';
    $command[] = $providerToml;
} else {
    send_json([
        'ok' => false,
        'error' => 'Codex cannot authenticate and no Ollama bridge is configured',
        'hint' => 'Set OPENAI key/auth for Codex or configure /home/u420196963/.ollama_base_url',
        'bridgeRequired' => $bridgeRequired,
        'bridgeAttemptError' => $bridgeAttemptError,
    ], 500);
}

$command[] = $finalPrompt;

$result = run_codex_cli($command, $workspace, $extraEnv, 45);
if (!($result['ok'] ?? false)) {
    send_json([
        'ok' => false,
        'error' => (string)($result['error'] ?? 'Codex CLI failed'),
        'provider' => 'codex-cli',
        'bridgeProvider' => $executionPath,
        'brainProvider' => $brainProvider,
        'brainModel' => $brainModel,
        'brainUsed' => $brainProvider === 'ollama',
        'brainError' => $brainError,
        'brainRewriteEnabled' => $brainRewriteEnabled,
        'finalPrompt' => $finalPrompt,
        'bridgeRequired' => $bridgeRequired,
        'bridgeAttemptError' => $bridgeAttemptError,
        'codex' => [
            'threadId' => $result['threadId'] ?? null,
            'events' => $result['events'] ?? [],
            'usage' => $result['usage'] ?? null,
            'exitCode' => $result['exitCode'] ?? null,
        ],
    ], 502);
}

send_json([
    'ok' => true,
    'provider' => 'codex-cli',
    'model' => $executionPath === 'ollama' ? $ollamaModel : $openaiModel,
    'responseId' => $result['threadId'] ?? null,
    'reply' => (string)$result['reply'],
    'brainProvider' => $brainProvider,
    'brainModel' => $brainModel,
    'brainUsed' => $brainProvider === 'ollama',
    'brainError' => $brainError,
    'brainRewriteEnabled' => $brainRewriteEnabled,
    'finalPrompt' => $finalPrompt,
    'bridgeRequired' => $bridgeRequired,
    'bridgeProvider' => $executionPath,
    'bridgeAttemptError' => $bridgeAttemptError,
    'codex' => [
        'threadId' => $result['threadId'] ?? null,
        'events' => $result['events'] ?? [],
        'usage' => $result['usage'] ?? null,
        'exitCode' => $result['exitCode'] ?? null,
    ],
]);
