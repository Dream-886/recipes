<?php
// 菜谱、照片上传/读取。
declare(strict_types=1);

function to_recipe(array $row): array {
    return [
        'id' => $row['id'],
        'title' => $row['title'],
        'ingredients' => parse_json_val($row['ingredients'], []),
        'steps' => parse_json_val($row['steps'], []),
        'tags' => parse_json_val($row['tags'], []),
        'notes' => $row['notes'] ?? '',
        'servings' => $row['servings'] ?? '',
        'time' => $row['time'] ?? '',
        'imageIds' => parse_json_val($row['image_ids'], []),
        'aiCover' => $row['ai_cover'] ?? '',
        'createdAt' => (int)$row['created_at'],
        'updatedAt' => (int)$row['updated_at'],
        'authorId' => $row['author_id'] ?? '',
        'authorName' => $row['author_name'] ?? '',
        'fromId' => $row['from_id'] ?? '',
        'fromName' => $row['from_name'] ?? '',
        'likes' => (int)($row['likes'] ?? 0),
        'liked' => !empty($row['liked']),
    ];
}

function recipe_row_for_user(string $id, string $viewerId): ?array {
    return db_one(
        'SELECT r.*, (SELECT COUNT(*) FROM recipe_likes rl WHERE rl.recipe_id = r.id) AS likes, EXISTS(SELECT 1 FROM recipe_likes rl2 WHERE rl2.recipe_id = r.id AND rl2.user_id = ?) AS liked FROM recipes r WHERE r.id = ? AND r.deleted = 0',
        [$viewerId, $id]
    );
}

function list_recipes(array $user): void {
    $since = (int)($_GET['since'] ?? 0);
    $base = 'SELECT r.*, (SELECT COUNT(*) FROM recipe_likes rl WHERE rl.recipe_id = r.id) AS likes, EXISTS(SELECT 1 FROM recipe_likes rl2 WHERE rl2.recipe_id = r.id AND rl2.user_id = ?) AS liked FROM recipes r WHERE r.deleted = 0';
    if ($since > 0) {
        $rows = db_all($base . ' AND r.updated_at > ? ORDER BY r.updated_at DESC LIMIT 500', [$user['id'], $since]);
    } else {
        $rows = db_all($base . ' ORDER BY r.updated_at DESC LIMIT 500', [$user['id']]);
    }
    $blocks = db_all('SELECT blocked_user_id FROM user_blocks WHERE user_id = ?', [$user['id']]);
    $hidden = [];
    foreach ($blocks as $b) $hidden[$b['blocked_user_id']] = true;
    if ($hidden) $rows = array_values(array_filter($rows, fn($r) => !isset($hidden[$r['author_id'] ?? ''])));
    respond_json(['recipes' => array_map('to_recipe', $rows)]);
}

function save_recipe(array $user, ?string $pathId = null): void {
    $body = input_json();
    if (!$body) respond_json(['error' => '内容不是合法的菜谱'], 400);
    $id = str_val($pathId ?: ($body['id'] ?? ''), 80);
    if ($id === '') $id = new_uuid();
    $existing = db_one('SELECT author_id FROM recipes WHERE id = ?', [$id]);
    if ($existing && ($existing['author_id'] ?? '') !== '' && $existing['author_id'] !== $user['id']) {
        respond_json(['error' => '这是别人加的菜谱，只有作者能改'], 403);
    }
    $title = str_val($body['title'] ?? '', ZHUOJI_MAX_TITLE) ?: '未命名菜谱';
    $now = now_ms();
    $createdAt = (int)($body['createdAt'] ?? 0) ?: $now;
    $imageIds = is_array($body['imageIds'] ?? null) ? array_slice($body['imageIds'], 0, 12) : [];
    $steps = is_array($body['steps'] ?? null) ? $body['steps'] : [];
    $isCopy = !empty($body['copyOf']);
    $fromId = $isCopy ? str_val($body['copyOf'], 80) : str_val($body['fromId'] ?? '', 80);
    $fromName = str_val($body['fromName'] ?? '', 40);
    $copiedCover = '';
    if ($isCopy && $fromId !== '') {
        $source = db_one('SELECT image_ids, ai_cover FROM recipes WHERE id = ?', [$fromId]);
        if ($source) {
            if (!$imageIds) {
                $sourceImages = parse_json_val($source['image_ids'], []);
                if (is_array($sourceImages)) $imageIds = array_slice($sourceImages, 0, 12);
            }
            $rawCover = (string)($source['ai_cover'] ?? '');
            if (preg_match('/\/api\/photos\/([a-zA-Z0-9]+)/', $rawCover, $m)) $copiedCover = request_origin_url() . '/api/photos/' . $m[1];
            elseif (preg_match('/^https?:\/\//', $rawCover)) $copiedCover = $rawCover;
        }
    }
    if ($copiedCover === '' && $isCopy) {
        $bodyCover = str_val($body['aiCover'] ?? '', 500);
        if (preg_match('/\/api\/photos\/([a-zA-Z0-9]+)/', $bodyCover, $m)) $copiedCover = request_origin_url() . '/api/photos/' . $m[1];
        elseif (preg_match('/^https?:\/\//', $bodyCover)) $copiedCover = $bodyCover;
    }
    $ingredients = json_encode(is_array($body['ingredients'] ?? null) ? $body['ingredients'] : [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $stepsJson = json_encode($steps, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $tagsJson = json_encode(is_array($body['tags'] ?? null) ? $body['tags'] : [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $imagesJson = json_encode($imageIds, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    db_run(
        'INSERT INTO recipes (id, title, ingredients, steps, tags, notes, servings, `time`, image_ids, created_at, updated_at, contributor, deleted, author_id, author_name, from_id, from_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?)
         ON DUPLICATE KEY UPDATE title=VALUES(title), ingredients=VALUES(ingredients), steps=VALUES(steps), tags=VALUES(tags), notes=VALUES(notes), servings=VALUES(servings), `time`=VALUES(`time`), image_ids=VALUES(image_ids), updated_at=VALUES(updated_at), deleted=0, author_id=VALUES(author_id), author_name=VALUES(author_name), from_id=VALUES(from_id), from_name=VALUES(from_name)',
        [$id, $title, $ingredients, $stepsJson, $tagsJson, str_val($body['notes'] ?? '', 8000), str_val($body['servings'] ?? '', 40), str_val($body['time'] ?? '', 40), $imagesJson, $createdAt, $now, $user['nick'], $user['id'], $user['nick'], $fromId, $fromName]
    );
    if ($isCopy && $copiedCover !== '') {
        db_run('UPDATE recipes SET ai_cover = ? WHERE id = ?', [$copiedCover, $id]);
    }
    if (!$existing && !$isCopy) {
        $gain = ZHUOJI_POINTS['recipe'];
        if ($imageIds && count($steps) >= 3) $gain += ZHUOJI_POINTS['rich'];
        award($user['id'], $gain, 'recipe', $id);
    }
    audit($user, $existing ? 'recipe.edit' : ($isCopy ? 'recipe.copy' : 'recipe.add'), $title);
    $row = recipe_row_for_user($id, $user['id']) ?? db_one('SELECT * FROM recipes WHERE id = ?', [$id]);
    respond_json(['recipe' => to_recipe($row)]);
}

function delete_recipe(array $user, string $id): void {
    $row = db_one('SELECT author_id FROM recipes WHERE id = ?', [$id]);
    if (!$row) respond_json(['error' => '没有这道菜'], 404);
    if (($row['author_id'] ?? '') !== '' && $row['author_id'] !== $user['id']) respond_json(['error' => '只有作者能删'], 403);
    $title = db_one('SELECT title FROM recipes WHERE id = ?', [$id]);
    db_run('UPDATE recipes SET deleted = 1, updated_at = ? WHERE id = ?', [now_ms(), $id]);
    audit($user, 'recipe.delete', $title['title'] ?? $id);
    respond_json(['ok' => true]);
}

function new_photo_key(): string {
    return bin2hex(random_bytes(9));
}

function store_photo_chunks(PDO $pdo, string $key, string $variant, string $type, string $bytes, ?int $created = null): int {
    $total = (int)ceil(strlen($bytes) / ZHUOJI_CHUNK);
    $created = $created ?? now_ms();
    $pdo->prepare('INSERT INTO photo_meta (`key`, variant, type, size, chunks, created) VALUES (?,?,?,?,?,?)')
        ->execute([$key, $variant, $type, strlen($bytes), $total, $created]);
    $st = $pdo->prepare('INSERT INTO photo_chunks (`key`, variant, idx, data) VALUES (?,?,?,?)');
    for ($i = 0; $i < $total; $i++) {
        $st->execute([$key, $variant, $i, substr($bytes, $i * ZHUOJI_CHUNK, ZHUOJI_CHUNK)]);
    }
    return $total;
}

function upload_photo(array $user): void {
    $limits = limits_of();
    $gate = throttle('photo:' . $user['id'], (int)$limits['photo'], ZHUOJI_LIMIT_WINDOWS['photo']);
    if (!$gate['ok']) respond_json(['error' => '传得太频繁了，歇一会儿再试'], 429);
    $variant = ($_GET['k'] ?? '') === 'thumb' ? 'thumb' : 'full';
    $len = (int)request_header('content-length');
    if ($len > ZHUOJI_MAX_BODY) respond_json(['error' => '图片太大了（上限 4MB）'], 413);
    $bytes = file_get_contents('php://input');
    if ($bytes === false) $bytes = '';
    if (strlen($bytes) === 0) respond_json(['error' => '空图片'], 400);
    if (strlen($bytes) > ZHUOJI_MAX_BODY) respond_json(['error' => '图片太大了（上限 4MB）'], 413);
    $key = preg_replace('/[^a-zA-Z0-9]/', '', (string)($_GET['key'] ?? ''));
    $key = substr($key, 0, 40);
    if ($key === '') $key = new_photo_key();
    $type = request_header('content-type') ?: 'image/jpeg';
    db_tx(function (PDO $pdo) use ($key, $variant, $type, $bytes) {
        store_photo_chunks($pdo, $key, $variant, $type, $bytes);
    });
    respond_json(['key' => $key, 'url' => request_origin_url() . '/api/photos/' . $key]);
}

function serve_photo(string $key, string $wanted): void {
    $variant = $wanted === 'thumb' ? 'thumb' : 'full';
    $meta = db_one('SELECT type, size FROM photo_meta WHERE `key` = ? AND variant = ?', [$key, $variant]);
    if (!$meta && $variant === 'thumb') {
        $variant = 'full';
        $meta = db_one('SELECT type, size FROM photo_meta WHERE `key` = ? AND variant = ?', [$key, $variant]);
    }
    if (!$meta) respond_json(['error' => 'not found'], 404);
    $rows = db_all('SELECT data FROM photo_chunks WHERE `key` = ? AND variant = ? ORDER BY idx ASC', [$key, $variant]);
    $out = '';
    foreach ($rows as $row) $out .= $row['data'];
    http_response_code(200);
    header('content-type: ' . ($meta['type'] ?: 'image/jpeg'));
    header('content-length: ' . strlen($out));
    header('cache-control: public, max-age=31536000, immutable');
    header('etag: "' . $key . '-' . $variant . '-' . strlen($out) . '"');
    echo $out;
    exit;
}
