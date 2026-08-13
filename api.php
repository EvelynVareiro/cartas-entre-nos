<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

/** @return never */
function respond(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

set_exception_handler(static function (Throwable $error): void {
    error_log('[Cartas entre nos] ' . $error->getMessage());
    respond([
        'ok' => false,
        'code' => 'SERVER_ERROR',
        'message' => 'Ocorreu um problema no servidor. Tente novamente em instantes.',
    ], 500);
});

$configFile = __DIR__ . '/config.php';
if (!is_file($configFile)) {
    respond(['ok' => false, 'code' => 'SETUP_REQUIRED', 'message' => 'O arquivo config.php ainda precisa ser criado.'], 503);
}

/** @var array<string,string> $config */
$config = require $configFile;
date_default_timezone_set($config['timezone'] ?? 'America/Sao_Paulo');

$sessionName = preg_replace('/[^a-zA-Z0-9_]/', '', $config['session_name'] ?? 'cartas_entre_nos');
session_name($sessionName ?: 'cartas_entre_nos');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
    'httponly' => true,
    'samesite' => 'Strict',
]);
session_start();

if (empty($_SESSION['csrf'])) {
    $_SESSION['csrf'] = bin2hex(random_bytes(24));
}

function database(array $config): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    foreach (['db_host', 'db_name', 'db_user', 'db_pass'] as $key) {
        $value = (string)($config[$key] ?? '');
        if ($value === '' || str_starts_with($value, 'SEU_') || str_starts_with($value, 'SUA_')) {
            respond([
                'ok' => false,
                'code' => 'SETUP_REQUIRED',
                'message' => 'Antes de entrar, preencha os dados do MySQL no arquivo config.php.',
            ], 503);
        }
    }

    try {
        $pdo = new PDO(
            sprintf('mysql:host=%s;dbname=%s;charset=utf8mb4', $config['db_host'], $config['db_name']),
            $config['db_user'],
            $config['db_pass'],
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]
        );
    } catch (PDOException $error) {
        error_log('[Cartas entre nos] Falha no MySQL: ' . $error->getMessage());
        respond([
            'ok' => false,
            'code' => 'DATABASE_CONNECTION',
            'message' => 'Não consegui conectar ao banco. Confira os quatro dados do MySQL em config.php.',
        ], 503);
    }

    bootstrapDatabase($pdo);
    return $pdo;
}

function bootstrapDatabase(PDO $pdo): void
{
    static $ready = false;
    if ($ready) {
        return;
    }

    $pdo->exec("CREATE TABLE IF NOT EXISTS cen_profiles (
        id VARCHAR(20) NOT NULL PRIMARY KEY,
        name VARCHAR(80) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $pdo->exec("CREATE TABLE IF NOT EXISTS cen_letters (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        author_id VARCHAR(20) NOT NULL,
        recipient_id VARCHAR(20) NOT NULL,
        parent_id BIGINT UNSIGNED NULL,
        subject VARCHAR(120) NOT NULL,
        body MEDIUMTEXT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        read_at DATETIME NULL,
        INDEX idx_letters_author (author_id, created_at),
        INDEX idx_letters_recipient (recipient_id, created_at),
        INDEX idx_letters_parent (parent_id),
        CONSTRAINT fk_letters_author FOREIGN KEY (author_id) REFERENCES cen_profiles(id),
        CONSTRAINT fk_letters_recipient FOREIGN KEY (recipient_id) REFERENCES cen_profiles(id),
        CONSTRAINT fk_letters_parent FOREIGN KEY (parent_id) REFERENCES cen_letters(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $pdo->exec("CREATE TABLE IF NOT EXISTS cen_letter_states (
        letter_id BIGINT UNSIGNED NOT NULL,
        profile_id VARCHAR(20) NOT NULL,
        is_archived TINYINT(1) NOT NULL DEFAULT 0,
        is_favorite TINYINT(1) NOT NULL DEFAULT 0,
        is_deleted TINYINT(1) NOT NULL DEFAULT 0,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (letter_id, profile_id),
        CONSTRAINT fk_states_letter FOREIGN KEY (letter_id) REFERENCES cen_letters(id) ON DELETE CASCADE,
        CONSTRAINT fk_states_profile FOREIGN KEY (profile_id) REFERENCES cen_profiles(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $profiles = [
        ['maria', 'Maria Luisa', '0303'],
        ['evelyn', 'Evelyn', '1008'],
    ];
    $exists = $pdo->prepare('SELECT 1 FROM cen_profiles WHERE id = ? LIMIT 1');
    $insert = $pdo->prepare('INSERT INTO cen_profiles (id, name, password_hash) VALUES (?, ?, ?)');
    foreach ($profiles as [$id, $name, $password]) {
        $exists->execute([$id]);
        if (!$exists->fetchColumn()) {
            $insert->execute([$id, $name, password_hash($password, PASSWORD_DEFAULT)]);
        }
    }
    $ready = true;
}

/** @return array<string,mixed> */
function jsonBody(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        respond(['ok' => false, 'code' => 'INVALID_JSON', 'message' => 'Os dados enviados são inválidos.'], 400);
    }
    return $data;
}

function requirePost(): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
        respond(['ok' => false, 'code' => 'METHOD_NOT_ALLOWED', 'message' => 'Ação não permitida.'], 405);
    }
}

function requireCsrf(): void
{
    $received = (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if ($received === '' || !hash_equals((string)($_SESSION['csrf'] ?? ''), $received)) {
        respond(['ok' => false, 'code' => 'INVALID_CSRF', 'message' => 'Sua sessão mudou. Atualize a página e tente novamente.'], 419);
    }
}

function currentUserId(): string
{
    $userId = (string)($_SESSION['user_id'] ?? '');
    if (!in_array($userId, ['maria', 'evelyn'], true)) {
        respond(['ok' => false, 'code' => 'AUTH_REQUIRED', 'message' => 'Entre no seu perfil para continuar.'], 401);
    }
    return $userId;
}

/** @return array<string,string> */
function userPayload(PDO $pdo, string $userId): array
{
    $partnerId = $userId === 'maria' ? 'evelyn' : 'maria';
    $stmt = $pdo->prepare('SELECT id, name FROM cen_profiles WHERE id IN (?, ?)');
    $stmt->execute([$userId, $partnerId]);
    $rows = [];
    foreach ($stmt->fetchAll() as $row) {
        $rows[$row['id']] = $row['name'];
    }
    return [
        'id' => $userId,
        'name' => $rows[$userId] ?? ($userId === 'maria' ? 'Maria Luisa' : 'Evelyn'),
        'partner_id' => $partnerId,
        'partner_name' => $rows[$partnerId] ?? ($partnerId === 'maria' ? 'Maria Luisa' : 'Evelyn'),
    ];
}

/** @return array<string,mixed> */
function findLetter(PDO $pdo, int $letterId, string $userId): array
{
    $stmt = $pdo->prepare('SELECT * FROM cen_letters WHERE id = ? AND (author_id = ? OR recipient_id = ?) LIMIT 1');
    $stmt->execute([$letterId, $userId, $userId]);
    $letter = $stmt->fetch();
    if (!$letter) {
        respond(['ok' => false, 'code' => 'NOT_FOUND', 'message' => 'Esta carta não foi encontrada.'], 404);
    }
    return $letter;
}

function textLength(string $text): int
{
    return function_exists('mb_strlen') ? mb_strlen($text, 'UTF-8') : strlen($text);
}

/** @return array{0:string,1:string} */
function validateLetterText(array $data): array
{
    $subject = trim((string)($data['subject'] ?? ''));
    $body = trim((string)($data['body'] ?? ''));
    if ($subject === '' || $body === '') {
        respond(['ok' => false, 'code' => 'REQUIRED_FIELDS', 'message' => 'Escreva o assunto e o conteúdo da carta.'], 422);
    }
    if (textLength($subject) > 120 || textLength($body) > 12000) {
        respond(['ok' => false, 'code' => 'TEXT_TOO_LONG', 'message' => 'A carta ultrapassou o limite de tamanho.'], 422);
    }
    return [$subject, $body];
}

function updateState(PDO $pdo, int $letterId, string $profileId, string $field, int $value): void
{
    if (!in_array($field, ['is_archived', 'is_favorite', 'is_deleted'], true)) {
        throw new InvalidArgumentException('Campo de estado inválido.');
    }
    $sql = "INSERT INTO cen_letter_states (letter_id, profile_id, {$field}, updated_at)
            VALUES (?, ?, ?, UTC_TIMESTAMP())
            ON DUPLICATE KEY UPDATE {$field} = VALUES({$field}), updated_at = UTC_TIMESTAMP()";
    $stmt = $pdo->prepare($sql);
    $stmt->execute([$letterId, $profileId, $value]);
}

function getStateValue(PDO $pdo, int $letterId, string $profileId, string $field): int
{
    if (!in_array($field, ['is_archived', 'is_favorite', 'is_deleted'], true)) {
        throw new InvalidArgumentException('Campo de estado inválido.');
    }
    $stmt = $pdo->prepare("SELECT {$field} FROM cen_letter_states WHERE letter_id = ? AND profile_id = ?");
    $stmt->execute([$letterId, $profileId]);
    return (int)($stmt->fetchColumn() ?: 0);
}

$action = (string)($_GET['action'] ?? 'session');
$pdo = database($config);

if ($action === 'session') {
    $userId = (string)($_SESSION['user_id'] ?? '');
    respond([
        'ok' => true,
        'csrf' => $_SESSION['csrf'],
        'user' => in_array($userId, ['maria', 'evelyn'], true) ? userPayload($pdo, $userId) : null,
    ]);
}

if ($action === 'login') {
    requirePost();
    $now = time();
    $attempts = array_values(array_filter((array)($_SESSION['login_attempts'] ?? []), static fn($time): bool => (int)$time > $now - 600));
    if (count($attempts) >= 7) {
        respond(['ok' => false, 'code' => 'RATE_LIMIT', 'message' => 'Muitas tentativas. Espere alguns minutos antes de tentar de novo.'], 429);
    }
    $data = jsonBody();
    $profileId = (string)($data['profile_id'] ?? '');
    $password = (string)($data['password'] ?? '');
    if (!in_array($profileId, ['maria', 'evelyn'], true)) {
        respond(['ok' => false, 'code' => 'INVALID_PROFILE', 'message' => 'Escolha um dos dois perfis.'], 422);
    }
    $stmt = $pdo->prepare('SELECT password_hash FROM cen_profiles WHERE id = ?');
    $stmt->execute([$profileId]);
    $hash = (string)$stmt->fetchColumn();
    if ($hash === '' || !password_verify($password, $hash)) {
        $attempts[] = $now;
        $_SESSION['login_attempts'] = $attempts;
        respond(['ok' => false, 'code' => 'INVALID_PASSWORD', 'message' => 'Essa senha não está certa. Tente novamente.'], 401);
    }
    session_regenerate_id(true);
    $_SESSION['user_id'] = $profileId;
    $_SESSION['login_attempts'] = [];
    $_SESSION['csrf'] = bin2hex(random_bytes(24));
    respond(['ok' => true, 'csrf' => $_SESSION['csrf'], 'user' => userPayload($pdo, $profileId)]);
}

if ($action === 'logout') {
    requirePost();
    requireCsrf();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'] ?? '', (bool)$params['secure'], (bool)$params['httponly']);
    }
    session_destroy();
    respond(['ok' => true]);
}

$userId = currentUserId();

if ($action === 'list') {
    $stmt = $pdo->prepare("SELECT
            l.id, l.author_id, l.recipient_id, l.parent_id, l.subject, l.body,
            l.created_at, l.updated_at, l.read_at,
            author.name AS author_name, recipient.name AS recipient_name,
            parent.subject AS parent_subject,
            COALESCE(state.is_archived, 0) AS is_archived,
            COALESCE(state.is_favorite, 0) AS is_favorite,
            (SELECT COUNT(*) FROM cen_letters reply WHERE reply.parent_id = l.id) AS reply_count,
            (SELECT MAX(reply.created_at) FROM cen_letters reply WHERE reply.parent_id = l.id) AS replied_at
        FROM cen_letters l
        INNER JOIN cen_profiles author ON author.id = l.author_id
        INNER JOIN cen_profiles recipient ON recipient.id = l.recipient_id
        LEFT JOIN cen_letters parent ON parent.id = l.parent_id
        LEFT JOIN cen_letter_states state ON state.letter_id = l.id AND state.profile_id = ?
        WHERE (l.author_id = ? OR l.recipient_id = ?)
          AND COALESCE(state.is_deleted, 0) = 0
        ORDER BY l.created_at DESC, l.id DESC");
    $stmt->execute([$userId, $userId, $userId]);
    respond(['ok' => true, 'letters' => $stmt->fetchAll()]);
}

requirePost();
requireCsrf();
$data = jsonBody();

if ($action === 'create_letter') {
    [$subject, $body] = validateLetterText($data);
    $recipientId = $userId === 'maria' ? 'evelyn' : 'maria';
    $parentId = !empty($data['parent_id']) ? (int)$data['parent_id'] : null;
    if ($parentId !== null) {
        findLetter($pdo, $parentId, $userId);
    }
    $stmt = $pdo->prepare('INSERT INTO cen_letters (author_id, recipient_id, parent_id, subject, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())');
    $stmt->execute([$userId, $recipientId, $parentId, $subject, $body]);
    respond(['ok' => true, 'id' => (int)$pdo->lastInsertId()], 201);
}

$letterId = (int)($data['id'] ?? 0);
if ($letterId < 1) {
    respond(['ok' => false, 'code' => 'INVALID_ID', 'message' => 'Carta inválida.'], 422);
}
$letter = findLetter($pdo, $letterId, $userId);

if ($action === 'update_letter') {
    if ($letter['author_id'] !== $userId) {
        respond(['ok' => false, 'code' => 'FORBIDDEN', 'message' => 'Somente quem escreveu pode editar esta carta.'], 403);
    }
    [$subject, $body] = validateLetterText($data);
    $stmt = $pdo->prepare('UPDATE cen_letters SET subject = ?, body = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?');
    $stmt->execute([$subject, $body, $letterId]);
    respond(['ok' => true]);
}

if ($action === 'mark_read') {
    if ($letter['recipient_id'] !== $userId) {
        respond(['ok' => false, 'code' => 'FORBIDDEN', 'message' => 'Somente quem recebeu pode marcar a carta como lida.'], 403);
    }
    $stmt = $pdo->prepare('UPDATE cen_letters SET read_at = COALESCE(read_at, UTC_TIMESTAMP()) WHERE id = ?');
    $stmt->execute([$letterId]);
    respond(['ok' => true]);
}

if ($action === 'toggle_favorite') {
    if ($letter['recipient_id'] !== $userId) {
        respond(['ok' => false, 'code' => 'FORBIDDEN', 'message' => 'Você pode favoritar as cartas que recebeu.'], 403);
    }
    $newValue = getStateValue($pdo, $letterId, $userId, 'is_favorite') ? 0 : 1;
    updateState($pdo, $letterId, $userId, 'is_favorite', $newValue);
    respond(['ok' => true, 'value' => $newValue]);
}

if ($action === 'toggle_archive') {
    $newValue = getStateValue($pdo, $letterId, $userId, 'is_archived') ? 0 : 1;
    updateState($pdo, $letterId, $userId, 'is_archived', $newValue);
    respond(['ok' => true, 'value' => $newValue]);
}

if ($action === 'delete_letter') {
    updateState($pdo, $letterId, $userId, 'is_deleted', 1);
    respond(['ok' => true]);
}

respond(['ok' => false, 'code' => 'UNKNOWN_ACTION', 'message' => 'Ação desconhecida.'], 404);
