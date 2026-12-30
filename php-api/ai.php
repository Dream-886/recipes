<?php
// 灼记 AI 相关接口（PHP 移植版），1:1 对应 worker/index.js 的 390–1994 行：
//   · 识别        ai_scan()                 POST /api/ai/scan
//   · 抖音导入    ai_import()               POST /api/ai/import
//   · 配料表反推  ai_formula()              POST /api/ai/formula
//   · 前端状态    ai_status()               GET  /api/ai/status
//   · 管理员额度  ai_quota()                GET  /api/admin/ai/quota
//   · AI 配图     admin_ai_covers() / admin_generate_cover()
//                 generate_recipe_cover() / optimize_recipe_cover()
// 提示词、错误文案、限流口径、额度统计、审计 detail 全部照 JS；
// 超时/错误码保持 timeout / network / expired / upstream / parse / empty。
declare(strict_types=1);

// ── 失败载体 ────────────────────────────────────────────
// JS 里靠 throw Error 并挂 .code/.status 传错误码，PHP 用异常类带出去。
class AiFail extends Exception {
    public string $aiCode = 'upstream';
    public int $aiStatus = 502;
}

function ai_fail(string $message, string $code = 'upstream', int $status = 502): AiFail {
    $e = new AiFail($message);
    $e->aiCode = $code;
    $e->aiStatus = $status;
    return $e;
}

// ── 常量 ────────────────────────────────────────────────
const ZHUOJI_IMPORT_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17_0 Mobile/15E148 Safari/604.1';
const ZHUOJI_IMPORT_MAX_IMAGES = 15;
const ZHUOJI_IMPORT_BATCH_SIZE = 5;
const ZHUOJI_VOLC_HOST = 'billing.volcengineapi.com';
const ZHUOJI_VOLC_SERVICE = 'billing';
const ZHUOJI_VOLC_REGION = 'cn-north-1';
const ZHUOJI_VOLC_VERSION = '2022-01-01';

// 配料表反推的两个版本：home 家庭厨房版（不加添加剂）/ factory 工厂版（1:1 复刻含添加剂）。
const ZHUOJI_FORMULA_VERSIONS = [
    'home' => [
        'id' => 'home',
        'label' => '家庭厨房版',
        'brief' => '家庭和厨房二合一的现制配方：小份能做、后厨也能按比例放大；除食品添加剂外，所有配料和做法都要尽量推理完整，不添加食品添加剂',
    ],
    'factory' => [
        'id' => 'factory',
        'label' => '工厂版',
        'brief' => '1:1 复刻的工厂配方：按标签上这瓶料汁原本的净含量/份量反推，所有配料和所有食品添加剂都要推理出来，给出该份量的用量与百分比、生产工艺和合规提示',
        'altField' => '工厂工艺与合规提示（加入顺序、溶解、后段添加、按 GB 2760 及当地法规允许范围使用等）',
    ],
];

// ── HTTP 小工具 ─────────────────────────────────────────
// POST JSON。返回 ['status','body','error','timeout']：error 非空=连不上，timeout=超时。
function curl_json(string $url, array $payload, array $headers, int $timeoutMs): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT_MS => min(10000, $timeoutMs),
        CURLOPT_TIMEOUT_MS => $timeoutMs,
    ]);
    $body = curl_exec($ch);
    $errno = curl_errno($ch);
    $err = curl_error($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if ($errno === CURLE_OPERATION_TIMEDOUT) return ['status' => 0, 'body' => '', 'error' => 'timeout', 'timeout' => true];
    if ($body === false) return ['status' => 0, 'body' => '', 'error' => $err !== '' ? $err : 'network', 'timeout' => false];
    return ['status' => $status, 'body' => (string)$body, 'error' => '', 'timeout' => false];
}

// 并发发多个 POST JSON（抖音导入的分组识别要并行，串行会超过前端 90 秒）。
function curl_json_multi(array $reqs, int $timeoutMs): array {
    $mh = curl_multi_init();
    $handles = [];
    foreach ($reqs as $i => $req) {
        $ch = curl_init($req['url']);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => json_encode($req['payload'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            CURLOPT_HTTPHEADER => $req['headers'],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT_MS => min(10000, $timeoutMs),
            CURLOPT_TIMEOUT_MS => $timeoutMs,
        ]);
        curl_multi_add_handle($mh, $ch);
        $handles[$i] = $ch;
    }
    do {
        $status = curl_multi_exec($mh, $running);
        if ($running) curl_multi_select($mh, 0.05);
    } while ($running && $status === CURLM_OK);
    $out = [];
    foreach ($handles as $i => $ch) {
        $errno = curl_errno($ch);
        $body = curl_multi_getcontent($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        if ($errno === CURLE_OPERATION_TIMEDOUT) {
            $out[$i] = ['status' => 0, 'body' => '', 'error' => 'timeout', 'timeout' => true];
        } elseif ($body === false || $errno !== 0) {
            $out[$i] = ['status' => 0, 'body' => '', 'error' => curl_error($ch) ?: 'network', 'timeout' => false];
        } else {
            $out[$i] = ['status' => $code, 'body' => (string)$body, 'error' => '', 'timeout' => false];
        }
        curl_multi_remove_handle($mh, $ch);
        curl_close($ch);
    }
    curl_multi_close($mh);
    return $out;
}

// 抓页面（抖音跳转解析用）。follow=false 时自己看 3xx 和 location。
function curl_page(string $url, array $headers, int $timeoutMs, bool $follow): array {
    $location = '';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => $follow,
        CURLOPT_MAXREDIRS => 5,
        CURLOPT_CONNECTTIMEOUT_MS => min(10000, $timeoutMs),
        CURLOPT_TIMEOUT_MS => $timeoutMs,
        CURLOPT_HEADERFUNCTION => function ($ch, $line) use (&$location) {
            if (stripos($line, 'location:') === 0) $location = trim(substr($line, 9));
            return strlen($line);
        },
    ]);
    $body = curl_exec($ch);
    $errno = curl_errno($ch);
    $err = curl_error($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if ($errno === CURLE_OPERATION_TIMEDOUT) return ['status' => 0, 'location' => '', 'body' => '', 'error' => 'timeout', 'timeout' => true];
    if ($body === false) return ['status' => 0, 'location' => '', 'body' => '', 'error' => $err !== '' ? $err : 'network', 'timeout' => false];
    return ['status' => $status, 'location' => $location, 'body' => (string)$body, 'error' => '', 'timeout' => false];
}

// 下载二进制（抖音图片）。返回 ['ok','data','mime','error','timeout']。
function curl_bin(string $url, array $headers, int $timeoutMs): array {
    $mime = '';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS => 5,
        CURLOPT_CONNECTTIMEOUT_MS => min(10000, $timeoutMs),
        CURLOPT_TIMEOUT_MS => $timeoutMs,
        CURLOPT_HEADERFUNCTION => function ($ch, $line) use (&$mime) {
            if (stripos($line, 'content-type:') === 0) $mime = trim(substr($line, 13));
            return strlen($line);
        },
    ]);
    $body = curl_exec($ch);
    $errno = curl_errno($ch);
    $err = curl_error($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if ($errno === CURLE_OPERATION_TIMEDOUT) return ['ok' => false, 'data' => '', 'mime' => '', 'error' => 'timeout', 'timeout' => true];
    if ($body === false) return ['ok' => false, 'data' => '', 'mime' => '', 'error' => $err !== '' ? $err : 'network', 'timeout' => false];
    return ['ok' => $status >= 200 && $status < 300, 'data' => (string)$body, 'mime' => $mime, 'error' => $status >= 200 && $status < 300 ? '' : ('status ' . $status), 'timeout' => false];
}

// ── AI 识别 ─────────────────────────────────────────────
function ai_scan_prompt(): string {
    return <<<'EOT'
你是一个中餐菜谱识别助手。用户会给你一张照片，可能是手写菜谱、印刷菜谱、笔记本一页、菜单，也可能只是做好的菜的成品照。
请尽力从中提取菜谱信息，只输出一个 JSON 对象，不要任何解释文字、不要 markdown 代码块。
JSON 结构固定为：
{"name":"菜名","desc":"一句话简介","serving":"份量，如 2人份","time":"耗时，如 30分钟","tags":["家常","快手"],"ingredients":[{"name":"食材名","amount":"用量，如 200g"}],"steps":["步骤1","步骤2"]}
规则：
1. 照片里能读到的文字优先照抄，不要编造图片中没有的用量；读不到用量就留空字符串。
2. 如果是成品照、纸上没写步骤，按这道菜的常规做法补全，并在 desc 末尾不加任何说明。
3. 菜名必须给出；食材至少 2 条；步骤至少 2 条，每步一句话，不要带「步骤1」这类前缀。
4. 不要输出 JSON 之外的内容。
EOT;
}

function strip_data_url($dataUrl): string {
    $text = is_string($dataUrl) ? $dataUrl : '';
    if (preg_match('~^data:([^;]+);base64,(.*)$~s', $text, $m)) return $m[2];
    return (string)preg_replace('~\s+~', '', $text);
}

// 消息 content 可能是字符串或分片数组，统一成一段文本。
function ai_content_text($content): string {
    if (is_string($content)) return $content;
    if (is_array($content)) {
        $out = '';
        foreach ($content as $part) {
            if (is_array($part) && isset($part['text']) && is_string($part['text'])) $out .= $part['text'];
        }
        return $out;
    }
    return '';
}

// 从模型回复里抠出第一个 {…} 并解析。chat 路径用：抠不出/解析失败抛 parse。
function parse_model_json($content) {
    $text = ai_content_text($content);
    if (!preg_match('~\{[\s\S]*\}~s', $text, $m)) return null;
    $parsed = json_decode($m[0], true);
    if (json_last_error() !== JSON_ERROR_NONE) return null;
    // JS：if (!parsed) throw —— null/false/0/'' 都算失败；空对象 {} 要放过（PHP 里是 []）。
    if ($parsed === null || $parsed === false || $parsed === 0 || $parsed === '') return null;
    return $parsed;
}

// 方舟 chat 接口的公共收尾：超时/断网/非 2xx/空回复/解析失败 → 抛 AiFail（带 code/status）。
function ark_process_result(array $resp): array {
    if ($resp['timeout']) throw ai_fail('AI 想太久了，再试一次', 'timeout', 504);
    if ($resp['error'] !== '') throw ai_fail('连不上 AI 识别服务，稍后再试', 'network', 502);
    if ($resp['status'] < 200 || $resp['status'] >= 300) {
        $detail = substr($resp['body'], 0, 300);
        $expired = $resp['status'] === 402 || $resp['status'] === 403
            || preg_match('~AccountOverdue|InsufficientBalance|ModelNotOpen|InvalidApiKey|AuthenticationError|QuotaExceeded|LimitExceeded~i', $detail);
        throw ai_fail(
            $expired ? 'AI 识别到期啦，续上之后就能继续用' : 'AI 识别服务忙不过来，过一会儿再试',
            $expired ? 'expired' : 'upstream',
            $expired ? 402 : 502,
        );
    }
    $data = json_decode($resp['body'], true);
    if (!is_array($data)) throw ai_fail('识别服务没有返回内容', 'empty', 502);
    $content = $data['choices'][0]['message']['content'] ?? null;
    if (!$content) throw ai_fail('识别服务没有返回内容', 'empty', 502);
    $parsed = parse_model_json($content);
    if ($parsed === null) throw ai_fail('AI 整理结果格式不对，再试一次', 'parse', 502);
    return ['data' => $parsed, 'usage' => $data['usage'] ?? null];
}

// chat 请求体（单发和并发共用，对应 JS 的 callArkChat / callArkImport 的 payload）。
function ark_chat_payload(string $model, string $prompt, array $dataUrls, array $opts = []): array {
    $content = [];
    foreach ($dataUrls as $url) $content[] = ['type' => 'image_url', 'image_url' => ['url' => (string)$url]];
    $content[] = ['type' => 'text', 'text' => $prompt];
    return [
        'model' => $model,
        'messages' => [['role' => 'user', 'content' => $content]],
        'temperature' => array_key_exists('temperature', $opts) && $opts['temperature'] !== null ? $opts['temperature'] : 0.1,
        'max_tokens' => (int)($opts['maxTokens'] ?? 2200),
        'thinking' => ['type' => 'disabled'],
    ];
}

// 方舟 chat 调用（入参是 data URL 数组；出参/错误码与 JS callArkChat 一致）。
function call_ark_chat(string $key, string $model, string $prompt, array $images, array $opts = []): array {
    $payload = ark_chat_payload($model, $prompt, $images, $opts);
    $timeout = (int)($opts['timeoutMs'] ?? 70000);
    $resp = curl_json(ZHUOJI_ARK_URL, $payload, ['content-type: application/json', 'authorization: Bearer ' . $key], $timeout);
    return ark_process_result($resp);
}

// 成员遇到 AI 余额/额度不足时，给所有管理员账号发一条系统通知。
function notify_ai_quota_admins(array $user, string $scene, string $reason, string $detail = ''): void {
    try {
        $admins = db_all("SELECT id FROM users WHERE role = 'admin' AND status = 1");
        if (!$admins) return;
        $nick = trim((string)($user['nick'] ?? ''));
        $username = trim((string)($user['username'] ?? ''));
        $who = $nick !== '' ? $nick : ($username !== '' ? $username : '一位成员');
        if ($nick !== '' && $username !== '' && $nick !== $username) $who .= '（@' . $username . '）';
        $isQuota = $reason === 'quota';
        $title = '成员 ' . $scene . ' 遇到' . ($isQuota ? '额度用完' : '余额不足');
        $body = $who . ' 在「' . $scene . '」时遇到' . ($isQuota ? '今日识别额度用完' : 'AI 余额/额度不足或服务到期') . '。';
        if ($detail !== '') $body .= ' 详情：' . mb_substr($detail, 0, 160);
        $ref = 'ai_quota|' . $reason . '|' . now_ms();
        foreach ($admins as $admin) {
            $aid = (string)($admin['id'] ?? '');
            if ($aid !== '') notify_user($aid, 'system', $title, $body, $ref);
        }
    } catch (Throwable $e) {
        // 通知失败不影响识别主流程
    }
}

function ai_scan(array $user): void {
    $key = ai_api_key();
    if ($key === '') {
        notify_ai_quota_admins($user, 'AI 识别', 'expired', 'AI 密钥未配置');
        respond_json(['error' => 'AI 识别到期啦', 'code' => 'expired'], 402);
    }
    // 识别一次要花掉几千 token，按人按天设个上限，别让额度被误刷光。
    $limits = limits_of();
    $gate = throttle('ai:' . $user['id'], (int)$limits['ai'], ZHUOJI_LIMIT_WINDOWS['ai']);
    if (!$gate['ok']) {
        notify_ai_quota_admins($user, 'AI 识别', 'quota', '今日识别次数达到上限');
        respond_json(['error' => '今天的识别次数用完了，明天再来', 'code' => 'quota'], 429);
    }

    $body = input_json() ?? [];
    $image = strip_data_url($body['image'] ?? null);
    if ($image === '' || strlen($image) < 200) respond_json(['error' => '图片内容为空'], 400);
    if (strlen($image) > 6 * 1024 * 1024) respond_json(['error' => '照片太大，请换一张'], 413);

    $mime = (isset($body['mime']) && is_string($body['mime']) && preg_match('~^image/~', $body['mime'])) ? $body['mime'] : 'image/jpeg';
    $payload = [
        'model' => ZHUOJI_ARK_MODEL,
        'messages' => [['role' => 'user', 'content' => [
            ['type' => 'image_url', 'image_url' => ['url' => 'data:' . $mime . ';base64,' . $image]],
            ['type' => 'text', 'text' => ai_scan_prompt()],
        ]]],
        'temperature' => 0.2,
        'max_tokens' => 1600,
        // 深度思考模型不关掉要先想几十秒，识别菜谱不需要想，直接关。
        'thinking' => ['type' => 'disabled'],
    ];
    // 75 秒还没回就收手：前端 90 秒超时，这里先停能给出更准的提示。
    $resp = curl_json(ZHUOJI_ARK_URL, $payload, ['content-type: application/json', 'authorization: Bearer ' . $key], 75000);
    if ($resp['timeout']) respond_json(['error' => 'AI 想太久了，换一张试试', 'code' => 'timeout'], 504);
    if ($resp['error'] !== '') respond_json(['error' => '连不上识别服务', 'code' => 'network'], 502);

    if ($resp['status'] < 200 || $resp['status'] >= 300) {
        $detail = substr($resp['body'], 0, 300);
        // 只有「没钱了 / 没开通 / 密钥失效」才算到期；别的照实说明。
        $expired = $resp['status'] === 402 || $resp['status'] === 403
            || preg_match('~AccountOverdue|InsufficientBalance|ModelNotOpen|InvalidApiKey|AuthenticationError|QuotaExceeded|LimitExceeded~i', $detail);
        if ($expired) {
            notify_ai_quota_admins($user, 'AI 识别', 'expired', $detail);
            respond_json(['error' => 'AI 识别到期啦', 'code' => 'expired', 'detail' => $detail], 402);
        }
        respond_json(['error' => '识别服务返回错误', 'code' => 'upstream', 'status' => $resp['status'], 'detail' => $detail], 502);
    }

    $data = json_decode($resp['body'], true);
    $content = is_array($data) ? ($data['choices'][0]['message']['content'] ?? null) : null;
    if (!$content) respond_json(['error' => '识别服务没有返回内容', 'code' => 'empty'], 502);

    $text = ai_content_text($content);
    if (!preg_match('~\{[\s\S]*\}~s', $text, $m)) respond_json(['error' => '识别结果格式不对', 'code' => 'parse'], 502);
    $recipe = json_decode($m[0], true);
    if (json_last_error() !== JSON_ERROR_NONE) respond_json(['error' => '识别结果格式不对', 'code' => 'parse'], 502);
    if (!is_array($recipe)) $recipe = [];

    $usage = is_array($data['usage'] ?? null) ? $data['usage'] : null;
    record_ai_usage($user, $usage, ZHUOJI_ARK_MODEL);
    audit($user, 'ai.scan', '', '输入 ' . (int)($usage['prompt_tokens'] ?? 0) . ' / 输出 ' . (int)($usage['completion_tokens'] ?? 0) . ' token');

    $tags = [];
    if (is_array($recipe['tags'] ?? null)) {
        foreach (array_slice($recipe['tags'], 0, 6) as $tag) {
            $t = trim((string)$tag);
            if ($t !== '') $tags[] = $t;
        }
    }
    $ingredients = [];
    if (is_array($recipe['ingredients'] ?? null)) {
        foreach (array_slice($recipe['ingredients'], 0, 40) as $item) {
            if (!is_array($item)) continue;
            $name = trim((string)($item['name'] ?? ''));
            if ($name === '') continue;
            $ingredients[] = ['name' => mb_substr($name, 0, 40), 'amount' => mb_substr(trim((string)($item['amount'] ?? '')), 0, 40)];
        }
    }
    $steps = [];
    if (is_array($recipe['steps'] ?? null)) {
        foreach (array_slice($recipe['steps'], 0, 30) as $step) {
            $s = trim((string)$step);
            if ($s !== '') $steps[] = $s;
        }
    }

    respond_json([
        'ok' => true,
        'model' => ZHUOJI_ARK_MODEL,
        'usage' => $usage,
        'recipe' => [
            'name' => mb_substr(trim((string)($recipe['name'] ?? '')), 0, 60),
            'desc' => mb_substr(trim((string)($recipe['desc'] ?? '')), 0, 200),
            'serving' => mb_substr(trim((string)($recipe['serving'] ?? '')), 0, 40),
            'time' => mb_substr(trim((string)($recipe['time'] ?? '')), 0, 40),
            'tags' => $tags,
            'ingredients' => $ingredients,
            'steps' => $steps,
        ],
    ]);
}

// ── 抖音图文导入 ────────────────────────────────────────
function is_douyin_host($host): bool {
    $h = strtolower((string)$host);
    return $h === 'douyin.com' || str_ends_with($h, '.douyin.com') || $h === 'iesdouyin.com' || str_ends_with($h, '.iesdouyin.com');
}

function is_douyin_image_host($host): bool {
    $h = strtolower((string)$host);
    foreach (['douyinpic.com', 'douyincdn.com', 'byteimg.com', 'zjcdn.com', 'pstatp.com', 'bytedance.com'] as $domain) {
        if ($h === $domain || str_ends_with($h, '.' . $domain)) return true;
    }
    return false;
}

// 从整段分享文案里抠出抖音链接。
function clean_share_url(string $raw): ?string {
    $text = $raw;
    $found = '';
    if (preg_match('~https?://[^\s"\'<>]+~i', $text, $m)) $found = $m[0];
    elseif (preg_match('~(?:www\.|v\.|m\.)?(?:ies)?douyin\.com/[^\s"\'<>]+~i', $text, $m)) $found = $m[0];
    if ($found === '') return null;
    $found = (string)preg_replace('~[），。；、,;!！?？]+$~u', '', $found);
    if (!preg_match('~^https?://~i', $found)) $found = 'https://' . $found;
    $parts = parse_url($found);
    if ($parts === false || !isset($parts['host'])) return null;
    return $found;
}

// 抖音作品地址 → 类型 + id；只有 id 时按 auto 处理（先当图文试，没图再报视频帖）。
function douyin_target_of(string $url): ?array {
    $path = (string)(parse_url($url, PHP_URL_PATH) ?? '');
    if (preg_match('~/(?:share/)?(note|video|shipin|slides)/(\d{8,})~i', $path, $m)) {
        $kind = strtolower($m[1]);
        return ['type' => ($kind === 'note' || $kind === 'slides') ? 'note' : 'video', 'id' => $m[2]];
    }
    $query = [];
    $qs = parse_url($url, PHP_URL_QUERY);
    if (is_string($qs)) parse_str($qs, $query);
    foreach (['modal_id', 'aweme_id', 'vid'] as $k) {
        $id = (string)($query[$k] ?? '');
        if ($id !== '' && preg_match('~^\d{8,}$~', $id)) return ['type' => 'auto', 'id' => $id];
    }
    return null;
}

// Location 相对地址拼完整 URL（JS 的 new URL(location, base) 的最小等价）。
function resolve_url(string $base, string $loc): string {
    $loc = trim($loc);
    if (preg_match('~^https?://~i', $loc)) return $loc;
    $p = parse_url($base);
    $scheme = $p['scheme'] ?? 'https';
    $host = $p['host'] ?? '';
    $port = isset($p['port']) ? ':' . $p['port'] : '';
    if (str_starts_with($loc, '//')) return $scheme . ':' . $loc;
    if (str_starts_with($loc, '/')) return $scheme . '://' . $host . $port . $loc;
    $path = $p['path'] ?? '/';
    $dir = substr($path, 0, (int)strrpos($path, '/') + 1);
    return $scheme . '://' . $host . $port . $dir . $loc;
}

// 跟着短链跳转，但只允许落在抖音自己的域名上，避免被拿来当任意 URL 代理。
function resolve_douyin_target(string $rawText): array {
    $start = clean_share_url($rawText);
    if ($start === null || !is_douyin_host((string)(parse_url($start, PHP_URL_HOST) ?? ''))) {
        throw ai_fail('没找到抖音链接，把整段分享文案粘进来试试', 'link', 400);
    }
    $direct = douyin_target_of($start);
    if ($direct) return $direct + ['shareUrl' => $start];

    $headers = [
        'user-agent: ' . ZHUOJI_IMPORT_UA,
        'accept-language: zh-CN,zh;q=0.9',
        'accept: text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    ];
    $current = $start;
    for ($hop = 0; $hop < 5; $hop++) {
        $page = curl_page($current, $headers, 15000, false);
        if ($page['error'] !== '') throw ai_fail('解析抖音链接失败，稍后再试', 'network', 400);
        if ($page['status'] >= 300 && $page['status'] < 400) {
            if ($page['location'] === '') break;
            $next = resolve_url($current, $page['location']);
            if (!is_douyin_host((string)(parse_url($next, PHP_URL_HOST) ?? ''))) break;
            $target = douyin_target_of($next);
            if ($target) return $target + ['shareUrl' => $next];
            $current = $next;
            continue;
        }
        if ($page['status'] >= 200 && $page['status'] < 300) {
            $html = $page['body'];
            $match = [];
            if (preg_match('~(?:https?://)?(?:www\.|m\.)?(?:ies)?douyin\.com/(?:share/)?(note|video|shipin)/(\d{8,})~i', $html, $match)
                || preg_match('~/(note|video|shipin)/(\d{8,})~i', $html, $match)) {
                $kind = strtolower($match[1]);
                return ['type' => $kind === 'note' ? 'note' : 'video', 'id' => $match[2], 'shareUrl' => $current];
            }
        }
        break;
    }
    throw ai_fail('没解析出抖音作品，换一条分享链接试试', 'link', 400);
}

// 分享页里的 window._ROUTER_DATA 就是页面数据本体。
function extract_router_data(string $html) {
    $at = strpos($html, 'window._ROUTER_DATA');
    if ($at === false) return null;
    $eq = strpos($html, '=', $at);
    if ($eq === false) return null;
    $end = strpos($html, '</script>', $eq);
    if ($end === false) return null;
    $raw = trim(substr($html, $eq + 1, $end - $eq - 1));
    if (str_ends_with($raw, ';')) $raw = substr($raw, 0, -1);
    $data = json_decode($raw, true);
    return json_last_error() === JSON_ERROR_NONE ? $data : null;
}

// 在 _ROUTER_DATA 里找作品节点：先看 loaderData 的 item_list，找不到就递归搜。
function find_douyin_item($data) {
    if (!is_array($data)) return null;
    $pages = (isset($data['loaderData']) && is_array($data['loaderData'])) ? array_values($data['loaderData']) : [];
    foreach ($pages as $page) {
        if (!is_array($page)) continue;
        $list = $page['videoInfoRes']['item_list'] ?? null;
        if (is_array($list) && count($list) > 0 && !empty($list[0])) return $list[0];
    }
    $walk = function ($node, $depth) use (&$walk) {
        if (!is_array($node) || $depth > 7) return null;
        if (isset($node['images']) && is_array($node['images']) && isset($node['aweme_id'])) return $node;
        $n = count($node);
        $isList = $n > 0 && array_keys($node) === range(0, $n - 1);
        $values = $isList ? array_slice($node, 0, 20) : array_values($node);
        foreach ($values as $value) {
            $found = $walk($value, $depth + 1);
            if ($found !== null) return $found;
        }
        return null;
    };
    return $walk($data, 0);
}

function load_douyin_note_item(string $id): array {
    $urls = [
        'https://www.iesdouyin.com/share/note/' . $id . '/',
        'https://m.douyin.com/share/note/' . $id,
    ];
    $headers = [
        'user-agent: ' . ZHUOJI_IMPORT_UA,
        'accept-language: zh-CN,zh;q=0.9',
        'accept: text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        'referer: https://www.douyin.com/',
    ];
    foreach ($urls as $url) {
        try {
            $page = curl_page($url, $headers, 20000, true);
            if ($page['error'] !== '' || $page['status'] < 200 || $page['status'] >= 300) continue;
            $data = extract_router_data($page['body']);
            $item = $data ? find_douyin_item($data) : null;
            if (is_array($item)) return $item;
        } catch (Throwable $e) {
            // 换下一个入口再试
        }
    }
    throw ai_fail('这个抖音图文暂时打不开，可能被平台限制了，截图发我也能识别', 'blocked', 400);
}

function pick_douyin_image_urls(array $entry): array {
    $urls = [];
    if (isset($entry['url_list']) && is_array($entry['url_list'])) {
        foreach ($entry['url_list'] as $url) if ($url) $urls[] = (string)$url;
    }
    if (!$urls) return [];
    // 优先 jpeg，兼容性稳；其余镜像地址留着当备用。
    $jpeg = [];
    $rest = [];
    foreach ($urls as $url) {
        if (preg_match('~\.jpe?g(\?|$)~i', $url)) $jpeg[] = $url;
        else $rest[] = $url;
    }
    return array_merge($jpeg, $rest);
}

function douyin_image_sources(array $item): array {
    // item.images 是完整图集；img_bitrate 里有时会少图，不能拿它替。
    $entries = (isset($item['images']) && is_array($item['images'])) ? $item['images'] : [];
    if (!$entries) {
        $bitrates = (isset($item['img_bitrate']) && is_array($item['img_bitrate'])) ? $item['img_bitrate'] : [];
        $preferred = null;
        foreach ($bitrates as $entry) {
            if (is_array($entry) && ($entry['name'] ?? '') === 'gear_960p') { $preferred = $entry; break; }
        }
        if (!$preferred) {
            foreach ($bitrates as $entry) {
                if (is_array($entry) && ($entry['name'] ?? '') === 'gear_480p') { $preferred = $entry; break; }
            }
        }
        if ($preferred && isset($preferred['images']) && is_array($preferred['images'])) $entries = $preferred['images'];
    }
    $out = [];
    foreach ($entries as $entry) {
        if (!is_array($entry)) continue;
        $list = pick_douyin_image_urls($entry);
        if ($list) $out[] = $list;
    }
    return $out;
}

function douyin_caption(array $item): string {
    $caption = isset($item['desc']) ? (string)$item['desc'] : '';
    $caption = (string)preg_replace('~https?://\S+~', '', $caption);
    return mb_substr(trim($caption), 0, 1200);
}

function douyin_tags(array $item, string $caption): array {
    $tags = [];
    if (isset($item['text_extra']) && is_array($item['text_extra'])) {
        foreach ($item['text_extra'] as $extra) {
            if (is_array($extra) && (int)($extra['type'] ?? 0) === 1 && !empty($extra['hashtag_name'])) {
                $tags[] = (string)$extra['hashtag_name'];
            }
        }
    }
    if (preg_match_all('~#([^\s#@]+)~u', $caption, $mm)) {
        foreach ($mm[1] as $t) $tags[] = $t;
    }
    $clean = [];
    foreach ($tags as $tag) {
        $t = trim($tag);
        if ($t === '') continue;
        if (!in_array($t, $clean, true)) $clean[] = $t;
    }
    $out = [];
    foreach ($clean as $tag) {
        if (preg_match('~抖音|上热门|dou\+|DOU~i', $tag)) continue;
        $out[] = $tag;
        if (count($out) >= 6) break;
    }
    return $out;
}

// 文案里最像菜名的一行：第一行 2–30 字直接用，否则退给第一个话题标签。
function guess_name_from_caption(string $caption, array $tags): string {
    $cleaned = (string)preg_replace('~#[^\s#]+~u', '', $caption);
    $cleaned = (string)preg_replace('~@[^\s]+~u', '', $cleaned);
    $cleaned = trim($cleaned);
    $lines = explode("\n", $cleaned);
    $firstLine = trim($lines[0] ?? '');
    $len = mb_strlen($firstLine, 'UTF-8');
    if ($firstLine !== '' && $len >= 2 && $len <= 30) return $firstLine;
    if ($tags) return (string)$tags[0];
    return '';
}

function download_douyin_image_once(string $url): array {
    $host = (string)(parse_url($url, PHP_URL_HOST) ?? '');
    if (!is_douyin_image_host($host)) throw ai_fail('图片地址不在白名单里', 'images', 502);
    $r = curl_bin($url, [
        'user-agent: ' . ZHUOJI_IMPORT_UA,
        'referer: https://www.iesdouyin.com/',
        'accept: image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    ], 10000);
    if ($r['error'] !== '') throw ai_fail('图片下载失败', 'images', 502);
    $len = strlen($r['data']);
    if ($len < 1000) throw ai_fail('图片内容为空', 'images', 502);
    if ($len > 5 * 1024 * 1024) throw ai_fail('图片太大', 'images', 502);
    $mime = trim(explode(';', $r['mime'])[0]);
    return [
        'mime' => preg_match('~^image\//i', $mime) ? $mime : 'image/jpeg',
        'data' => base64_encode($r['data']),
    ];
}

// 每张图的候选地址：主地址 + 一个不同域名的备用地址在前，其余镜像垫后。
function douyin_candidate_urls($source): array {
    $urls = is_array($source) ? array_values(array_filter($source, 'is_string')) : [(string)$source];
    if (!$urls) return [];
    $hostOf = fn(string $u): string => (string)(parse_url($u, PHP_URL_HOST) ?? '');
    $first = $urls[0];
    $second = '';
    foreach ($urls as $u) {
        if ($hostOf($u) !== $hostOf($first)) { $second = $u; break; }
    }
    $head = array_values(array_filter([$first, $second]));
    $rest = [];
    foreach ($urls as $u) {
        if (!in_array($u, $head, true)) $rest[] = $u;
    }
    return array_merge($head, $rest);
}

// 一批图并发下载（JS 是 Promise.allSettled 全并发；串行 15 张会拖过前端超时）：
// 第一轮所有图的前两个候选一起发，谁先成用谁；没成的图再把剩余镜像逐个兜底。
// 只收成功的，顺序与入参一致，失败的由调用方按数量差提示。
function download_douyin_images(array $sources): array {
    $plans = [];
    foreach ($sources as $src) $plans[] = douyin_candidate_urls($src);

    $mh = curl_multi_init();
    $handles = [];   // [imgIdx][url] => handle
    $mimes = [];     // [imgIdx][url] => content-type
    foreach ($plans as $i => $urls) {
        foreach (array_slice($urls, 0, 2) as $u) {
            $host = (string)(parse_url($u, PHP_URL_HOST) ?? '');
            if ($host === '' || !is_douyin_image_host($host)) continue; // 白名单：不当任意下载代理
            $ch = curl_init($u);
            // 闭包按引用回写 content-type：键用局部变量拷贝，避免循环里引用串位。
            $idx = $i;
            $ukey = $u;
            $mimes[$idx][$ukey] = '';
            curl_setopt_array($ch, [
                CURLOPT_HTTPHEADER => [
                    'user-agent: ' . ZHUOJI_IMPORT_UA,
                    'referer: https://www.iesdouyin.com/',
                    'accept: image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
                ],
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_FOLLOWLOCATION => true,
                CURLOPT_MAXREDIRS => 5,
                CURLOPT_CONNECTTIMEOUT_MS => 10000,
                CURLOPT_TIMEOUT_MS => 10000,
                CURLOPT_HEADERFUNCTION => function ($ch, $line) use (&$mimes, $idx, $ukey) {
                    if (stripos($line, 'content-type:') === 0) $mimes[$idx][$ukey] = trim(substr($line, 13));
                    return strlen($line);
                },
            ]);
            curl_multi_add_handle($mh, $ch);
            $handles[$i][$u] = $ch;
        }
    }
    do {
        $st = curl_multi_exec($mh, $running);
        if ($running) curl_multi_select($mh, 0.05);
    } while ($running && $st === CURLM_OK);

    $picked = []; // [imgIdx] => ['mime','data']
    foreach ($handles as $i => $byUrl) {
        foreach ($byUrl as $u => $ch) {
            $errno = curl_errno($ch);
            $body = curl_multi_getcontent($ch);
            $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            curl_multi_remove_handle($mh, $ch);
            curl_close($ch);
            if (isset($picked[$i]) || $errno !== 0 || $body === false) continue;
            if ($code >= 200 && $code < 300 && strlen($body) >= 1000 && strlen($body) <= 5 * 1024 * 1024) {
                $mime = trim(explode(';', (string)($mimes[$i][$u] ?? ''))[0]);
                $picked[$i] = [
                    'mime' => preg_match('~^image\//i', $mime) ? $mime : 'image/jpeg',
                    'data' => base64_encode((string)$body),
                ];
            }
        }
    }
    curl_multi_close($mh);

    $images = [];
    foreach ($plans as $i => $urls) {
        if (isset($picked[$i])) { $images[] = $picked[$i]; continue; }
        // 没抢到的：剩余镜像逐个试（JS 的兜底语义）
        $lastError = null;
        foreach (array_slice($urls, 2) as $u) {
            try {
                $images[] = download_douyin_image_once($u);
                $lastError = 'ok';
                break;
            } catch (Throwable $e) {
                $lastError = $e;
            }
        }
        if ($lastError === 'ok') continue;
        // JS：raced>1（抢过两个镜像）就不再回头重试主地址；只有一个候选时才重试一次。
        if (count($urls) === 1) {
            try {
                $images[] = download_douyin_image_once($urls[0]);
                continue;
            } catch (Throwable $e) {
                $lastError = $e;
            }
        }
        // 这张放弃，调用方按数量差提醒用户
    }
    return $images;
}

function import_scan_prompt(int $start, int $end, int $total, int $groupIndex, int $groupCount, string $caption): string {
    return implode("\n", [
        '你是一个中餐菜谱整理助手。下面是从一个抖音图文帖里取出的连续图片（第 ' . $start . '–' . $end . ' 张，共 ' . $total . ' 张；这是第 ' . ($groupIndex + 1) . '/' . $groupCount . ' 组），并附有原帖文案。',
        '请把这几张图片里出现的菜谱信息提取出来。图片可能只包含食材图、步骤图或成品图的一部分，只提取本组图片里真实出现的内容；本组没有的字段就返回空数组或空字符串。',
        '原帖文案：' . ($caption !== '' ? '"""' . $caption . '"""' : '（无）'),
        '只输出一个 JSON 对象，不要任何解释文字、不要 markdown 代码块。',
        'JSON 结构固定为：',
        '{"name":"菜名（本组看不出就留空字符串）","desc":"一句话简介","serving":"份量，如 2人份","time":"耗时，如 30分钟","tags":["家常"],"ingredients":[{"name":"食材名","amount":"用量，如 200g"}],"steps":["步骤1","步骤2"]}',
        '规则：',
        '1. 图片里能读到的文字照抄，不要编造图片和文案里没有的用量；读不到用量就留空字符串。',
        '2. 不要把图片上的水印、账号名、点赞数、团购信息、话题标签当成菜谱内容。',
        '3. 如果文案里有菜名或要点，可以用于补全 name/desc/serving/time，但不要虚构用量。',
        '4. 步骤按图片顺序整理，每步一句话，不要带「步骤1」「图一」这类前缀；重复的步骤合并。',
        '5. 只输出 JSON。',
    ]);
}

function normalize_imported_recipe($recipe): array {
    if (!is_array($recipe)) return ['name' => '', 'desc' => '', 'serving' => '', 'time' => '', 'tags' => [], 'ingredients' => [], 'steps' => []];
    $tags = [];
    if (is_array($recipe['tags'] ?? null)) {
        foreach (array_slice($recipe['tags'], 0, 6) as $tag) {
            $t = trim((string)$tag);
            if ($t !== '') $tags[] = $t;
        }
    }
    $ingredients = [];
    if (is_array($recipe['ingredients'] ?? null)) {
        foreach (array_slice($recipe['ingredients'], 0, 40) as $item) {
            if (!is_array($item)) continue;
            $name = trim((string)($item['name'] ?? ''));
            if ($name === '') continue;
            $ingredients[] = ['name' => mb_substr($name, 0, 40), 'amount' => mb_substr(trim((string)($item['amount'] ?? '')), 0, 40)];
        }
    }
    $steps = [];
    if (is_array($recipe['steps'] ?? null)) {
        foreach (array_slice($recipe['steps'], 0, 30) as $step) {
            $s = trim((string)$step);
            if ($s !== '') $steps[] = $s;
        }
    }
    return [
        'name' => mb_substr(trim((string)($recipe['name'] ?? '')), 0, 60),
        'desc' => mb_substr(trim((string)($recipe['desc'] ?? '')), 0, 200),
        'serving' => mb_substr(trim((string)($recipe['serving'] ?? '')), 0, 40),
        'time' => mb_substr(trim((string)($recipe['time'] ?? '')), 0, 40),
        'tags' => $tags,
        'ingredients' => $ingredients,
        'steps' => $steps,
    ];
}

// 各组结果合成一道菜：字段取第一个非空，食材按名去重补用量，步骤清洗去重。
function merge_imported_recipes(array $parts, string $caption, array $tags): array {
    $merged = ['name' => '', 'desc' => '', 'serving' => '', 'time' => '', 'tags' => [], 'ingredients' => [], 'steps' => []];
    foreach ($parts as $part) {
        if ($merged['name'] === '' && ($part['name'] ?? '') !== '') $merged['name'] = $part['name'];
        if ($merged['desc'] === '' && ($part['desc'] ?? '') !== '') $merged['desc'] = $part['desc'];
        if ($merged['serving'] === '' && ($part['serving'] ?? '') !== '') $merged['serving'] = $part['serving'];
        if ($merged['time'] === '' && ($part['time'] ?? '') !== '') $merged['time'] = $part['time'];
        foreach (($part['tags'] ?? []) as $tag) {
            if ($tag !== '' && !in_array($tag, $merged['tags'], true)) $merged['tags'][] = $tag;
        }
        foreach (($part['ingredients'] ?? []) as $ingredient) {
            $name = trim((string)($ingredient['name'] ?? ''));
            if ($name === '') continue;
            $key = (string)preg_replace('~[\s\x{3000}\x{00A0}]+~u', '', $name);
            $existingIndex = null;
            foreach ($merged['ingredients'] as $idx => $item) {
                if (preg_replace('~[\s\x{3000}\x{00A0}]+~u', '', $item['name']) === $key) { $existingIndex = $idx; break; }
            }
            if ($existingIndex !== null) {
                // 同一种食材只补一次用量（JS：!existing.amount && ingredient.amount）
                if ($merged['ingredients'][$existingIndex]['amount'] === '' && ($ingredient['amount'] ?? '') !== '') {
                    $merged['ingredients'][$existingIndex]['amount'] = trim((string)$ingredient['amount']);
                }
            } else {
                $merged['ingredients'][] = [
                    'name' => mb_substr($name, 0, 40),
                    'amount' => mb_substr(trim((string)($ingredient['amount'] ?? '')), 0, 40),
                ];
            }
        }
        foreach (($part['steps'] ?? []) as $step) {
            $cleaned = (string)$step;
            $cleaned = (string)preg_replace('/^(步骤|Step)\s*\d+[：:.、\s-]*/i', '', $cleaned);
            $cleaned = (string)preg_replace('/^[0-9一二三四五六七八九十]+[、.．)\s]+/', '', $cleaned);
            $cleaned = trim($cleaned);
            if ($cleaned === '') continue;
            if (mb_strlen($cleaned) > 240) continue;
            if (!in_array($cleaned, $merged['steps'], true)) $merged['steps'][] = $cleaned;
        }
    }
    if ($merged['name'] === '') $merged['name'] = guess_name_from_caption($caption, $tags);
    foreach ($tags as $tag) {
        if ($tag !== '' && !in_array($tag, $merged['tags'], true)) $merged['tags'][] = $tag;
    }
    $merged['tags'] = array_slice($merged['tags'], 0, 6);
    $merged['ingredients'] = array_slice($merged['ingredients'], 0, 40);
    $merged['steps'] = array_slice($merged['steps'], 0, 30);
    return $merged;
}

function ai_import(array $user): void {
    $key = ai_api_key();
    if ($key === '') {
        notify_ai_quota_admins($user, '抖音图文识别', 'expired', 'AI 密钥未配置');
        respond_json(['error' => 'AI 识别到期啦', 'code' => 'expired'], 402);
    }
    $limits = limits_of();
    $gate = throttle('ai:' . $user['id'], (int)$limits['ai'], ZHUOJI_LIMIT_WINDOWS['ai']);
    if (!$gate['ok']) {
        notify_ai_quota_admins($user, '抖音图文识别', 'quota', '今日识别次数达到上限');
        respond_json(['error' => '今天的识别次数用完了，明天再来', 'code' => 'quota'], 429);
    }

    $body = input_json() ?? [];
    $rawText = trim(str_val($body['text'] ?? '', 2000));
    if ($rawText === '') respond_json(['error' => '把抖音分享链接或整段文案贴进来'], 400);

    try {
        $target = resolve_douyin_target($rawText);
    } catch (AiFail $e) {
        respond_json(['error' => $e->getMessage(), 'code' => $e->aiCode], 400);
    }
    if (($target['type'] ?? '') !== 'note') {
        respond_json(['error' => '这是视频帖，目前先支持抖音图文帖；视频可以先截图或拍照识别', 'code' => 'video'], 400);
    }

    try {
        $item = load_douyin_note_item((string)$target['id']);
    } catch (AiFail $e) {
        respond_json(['error' => $e->getMessage(), 'code' => $e->aiCode], 400);
    }

    $allSources = douyin_image_sources($item);
    $allImageUrls = array_map(fn($list): string => (string)($list[0] ?? ''), $allSources);
    if (!$allImageUrls) {
        respond_json(['error' => '这篇内容看起来是视频，先支持抖音图文帖；可以截图或拍照识别', 'code' => 'video'], 400);
    }
    $imageUrls = array_slice($allImageUrls, 0, ZHUOJI_IMPORT_MAX_IMAGES);
    $imageSources = array_slice($allSources, 0, ZHUOJI_IMPORT_MAX_IMAGES);
    $warnings = [];
    if (count($allImageUrls) > ZHUOJI_IMPORT_MAX_IMAGES) {
        $warnings[] = '这篇图文共 ' . count($allImageUrls) . ' 张，先整理了前 ' . ZHUOJI_IMPORT_MAX_IMAGES . ' 张';
    }

    // 并发下载（JS 的 Promise.allSettled 等价物）；有一张没下下来不算失败，最后统一提醒。
    $images = download_douyin_images($imageSources);
    if (!$images) {
        respond_json(['error' => '图文里的图片没下载下来，稍后再试，或者截图发我识别', 'code' => 'images'], 502);
    }
    if (count($images) < count($imageUrls)) {
        $warnings[] = '有 ' . (count($imageUrls) - count($images)) . ' 张图没下载下来，检查一下食材和步骤是否完整';
    }

    $caption = douyin_caption($item);
    $tags = douyin_tags($item, $caption);
    $author = mb_substr(trim((string)($item['author']['nickname'] ?? '')), 0, 40);
    $groups = [];
    for ($index = 0; $index < count($images); $index += ZHUOJI_IMPORT_BATCH_SIZE) {
        $groups[] = ['start' => $index, 'images' => array_slice($images, $index, ZHUOJI_IMPORT_BATCH_SIZE)];
    }

    // 分组并行识别：串行三组会超过前端 90 秒。
    $reqs = [];
    foreach ($groups as $gi => $group) {
        $start = $group['start'] + 1;
        $end = $group['start'] + count($group['images']);
        $prompt = import_scan_prompt($start, $end, count($images), $gi, count($groups), $caption);
        $dataUrls = [];
        foreach ($group['images'] as $image) $dataUrls[] = 'data:' . $image['mime'] . ';base64,' . $image['data'];
        $reqs[$gi] = [
            'url' => ZHUOJI_ARK_URL,
            'payload' => ark_chat_payload(ZHUOJI_ARK_MODEL, $prompt, $dataUrls, ['maxTokens' => 1600, 'temperature' => 0.2]),
            'headers' => ['content-type: application/json', 'authorization: Bearer ' . $key],
        ];
    }
    $results = curl_json_multi($reqs, 90000);

    $parts = [];
    $totalUsage = ['prompt_tokens' => 0, 'completion_tokens' => 0, 'total_tokens' => 0];
    $failures = [];
    foreach ($groups as $gi => $group) {
        try {
            $result = ark_process_result($results[$gi]);
            $parts[] = normalize_imported_recipe($result['data']);
            $usage = is_array($result['usage']) ? $result['usage'] : [];
            $p = (int)($usage['prompt_tokens'] ?? 0);
            $c = (int)($usage['completion_tokens'] ?? 0);
            $t = isset($usage['total_tokens']) && $usage['total_tokens'] ? (int)$usage['total_tokens'] : $p + $c;
            $totalUsage['prompt_tokens'] += $p;
            $totalUsage['completion_tokens'] += $c;
            $totalUsage['total_tokens'] += $t;
        } catch (AiFail $failure) {
            $failures[] = $failure;
        }
    }

    $expiredFailure = null;
    foreach ($failures as $failure) {
        if ($failure->aiCode === 'expired') { $expiredFailure = $failure; break; }
    }
    if ($expiredFailure) {
        notify_ai_quota_admins($user, '抖音图文识别', 'expired', $expiredFailure->getMessage());
    }
    if (!$parts) {
        $failure = $failures[0] ?? null;
        $code = $failure ? $failure->aiCode : 'upstream';
        $status = $failure ? $failure->aiStatus : 502;
        respond_json(['error' => $failure ? $failure->getMessage() : '识别失败', 'code' => $code], $status);
    }
    if ($failures) {
        $warnings[] = '有 ' . count($failures) . ' 组图片没读出来，检查一下步骤是否完整';
    }

    $merged = merge_imported_recipes($parts, $caption, $tags);
    if ($merged['name'] === '' && !$merged['ingredients'] && !$merged['steps']) {
        respond_json(['error' => '这篇图文里没认出菜谱内容，换一篇试试', 'code' => 'empty'], 422);
    }

    record_ai_usage($user, $totalUsage, ZHUOJI_ARK_MODEL);
    audit($user, 'ai.import', '', '抖音图文 ' . count($images) . ' 张 / ' . count($groups) . ' 组 / 输入 ' . $totalUsage['prompt_tokens'] . ' 输出 ' . $totalUsage['completion_tokens'] . ' token');

    respond_json([
        'ok' => true,
        'model' => ZHUOJI_ARK_MODEL,
        'usage' => $totalUsage,
        'recipe' => $merged,
        'warnings' => $warnings,
        'source' => [
            'platform' => 'douyin',
            'author' => $author,
            'noteId' => (string)$target['id'],
            'url' => 'https://www.douyin.com/note/' . $target['id'],
            'imageCount' => count($allImageUrls),
            'caption' => $caption,
        ],
    ]);
}

// ── 配料表反推料汁 ──────────────────────────────────────
// 第一步：豆包 Pro 读标签照片，只做结构化提取；
// 第二步：豆包 Lite 拿提取结果反推配方并复核，不读图，省额度。
function label_extract_prompt(): string {
    return <<<'EOT'
你是食品标签识别助手。最多 3 张照片，是调味料/料汁瓶身标签，分别可能拍到配料表、营养成分表、产品名称和净含量/生产信息；请综合所有照片提取完整信息。
请准确提取标签上的公开信息，只输出一个 JSON 对象，不要任何解释文字、不要 markdown 代码块。
JSON 结构固定为：
{"product":{"name":"产品名称","netContent":"净含量","manufacturer":"生产商，可不填"},"ingredients":["按标签从上到下/从多到少顺序列出每个配料，复合配料保留括号内容"],"additives":["从配料表里单独挑出的食品添加剂，如谷氨酸钠、5'-呈味核苷酸二钠、黄原胶、苯甲酸钠、山梨酸钾、焦糖色、食用香精等"],"allergens":["过敏原提示"],"nutrition":{"basis":"每100g / 每100ml / 每份（带克数）","energyKj":null,"proteinG":null,"fatG":null,"carbsG":null,"sodiumMg":null,"sugarG":null},"claims":["零添加等宣传语"],"rawText":"配料表和营养成分表的原始文字，尽量逐字照抄"}
规则：
1. 照实抄标签，不要推测标签上没有的配料或数值；看不清的字段留空字符串或 null。
2. ingredients 必须保持标签上的排列顺序；additives 可以是 ingredients 里挑出来的子集，不要重复创造标签上没有的添加剂。
3. 营养成分表务必看清基准，按标签原样记下并在 basis 里写明是每100g、每100ml还是每份多少克/毫升；数值不要自己换算。
4. 只输出 JSON。
EOT;
}

function formula_review_prompt(array $label, string $version = 'home'): string {
    $mode = ZHUOJI_FORMULA_VERSIONS[$version] ?? ZHUOJI_FORMULA_VERSIONS['home'];
    if (($mode['id'] ?? '') === 'factory') {
        $rules = [
            '1. 目标是对这瓶产品做 1:1 复刻，按这瓶料汁原本的份量反推：以标签数据里的 product.netContent（净含量）作为成品份量（例如 200ml、150g），所有配料用量都按这个份量来，不要擅自改成 10kg 等大批次；如果净含量缺失，才按常见单瓶份量 200–500g（或 ml）估算，并在 caveats 里写明这是估算。把标签上的所有配料（复合配料展开到具体成分）和所有食品添加剂都推理出来，按标签原顺序排列；所有配料给克/毫升用量和百分比（%），百分比合计约 100%。',
            '2. 尽量让配方符合标签营养：钠 mg × 2.54 ÷ 1000 = 盐的克数；同时参考糖/碳水、脂肪和能量，不要做出钠或糖明显离谱的复刻配方。',
            '3. 保留标签上能合理推断的食品添加剂，并补全实现该风味和货架期通常需要的添加剂功能类别（如增味剂、增稠剂、乳化剂、防腐剂、酸度调节剂、着色剂、食用香精等）。在 additivePlan 的 homeAlternative 字段里写工厂工艺与合规提示（加入顺序、先溶解后加入、后段添加、杀菌/灌装配合、按 GB 2760 及当地法规允许范围使用，具体限量以国标和工艺试验为准）。绝对不要给出违法或超限量用法。',
            '4. 步骤要写清工厂生产工艺（按这瓶净含量的配方执行）：原料预处理、称量、混合/胶体磨/均质、加热或杀菌（温度与时间）、灌装、冷却、检验；写出关键控制点（如 pH、糖度/盐度、固形物、杀菌条件）和保质期估算。',
            '5. caveats 必须明确提醒：这是按公开标签 1:1 复刻推理的参考配方，不是原厂配方；食品添加剂使用与标签标识须符合 GB 2760、GB 7718 及当地食品生产许可法规；正式生产前要做小试、稳定性和微生物验证。',
            '6. 标签没写但量产通常需要的加工配料/添加剂可以合理推断，并标注为推断项；不要虚构与产品明显无关的配料。标签缺配料表或营养信息太少时 confidence 标 low 并在 caveats 里说明，无法确认的工艺参数标成估算/需要小试确认。',
        ];
        $schema = '{"name":"料汁/菜谱名称（如：蒜蓉辣酱（AI反推复刻））","desc":"一句话简介","serving":"成品约（按标签净含量，如 200ml / 150g）","time":"约 XX 分钟（含杀菌灌装）","tags":["复刻料汁","凉拌"],"ingredients":[{"name":"配料名","amount":"如 30g / 15%"}],"steps":["步骤1","步骤2"],"additivePlan":[{"name":"食品添加剂名","role":"功能类别与作用","homeAlternative":"' . $mode['altField'] . '"}],"nutritionCheck":{"labelBasis":"每100g","labelSodiumMg":3200,"saltEquivalentG":8.1,"note":"按配方估算的钠/糖与标签的对照说明"},"confidence":"high|medium|low","caveats":["需要用户注意的点"]}';
    } else {
        $rules = [
            '1. 目标是把这瓶产品的风味和配料做出现制复刻：除食品添加剂外，所有配料都要尽量推理完整，并在 serving 里写明可按比例放大到后厨批量。',
            '2. 配料表顺序按加入量从多到少，前几位可作大致依据；但低于2%的配料不一定按顺序，不要机械照搬比例，要结合调味常识补全所有非添加剂配料（主料、辅料、香辛料、酸/甜/鲜/咸来源等）。',
            '3. 尽量让配方符合标签营养：钠 mg × 2.54 ÷ 1000 = 盐的克数；同时参考糖/碳水、脂肪和能量，不要做出钠或糖明显离谱的配方。',
            '4. 这是一个版本同时适合家庭厨房和餐厅后厨现制：默认按家庭小份给配方（成品约 300–500g），用量优先给克数，可用勺/杯辅助；后厨可按比例放大。',
            '5. 不要列任何食品添加剂，不要出现防腐剂、增稠剂、乳化剂等添加剂名称或用量，additivePlan 必须返回空数组 []。增稠、提鲜、保鲜用厨房常规食材和做法解决（如淀粉、高汤、常见调味料、冷藏或冷冻尽快食用）。',
            '6. 步骤按现制做法写清楚（可含后厨批量操作要点：投料顺序、火候与时间、冷却分装、冷藏 3–5 天或按份冷冻）；标签缺配料表或营养信息太少时 confidence 标 low 并在 caveats 里说明，不要虚构与产品明显无关的配料，但可用常见厨房食材补全并说明是近似复刻、不是原厂配方。',
        ];
        $schema = '{"name":"料汁/菜谱名称（如：蒜蓉辣酱（AI反推复刻））","desc":"一句话简介","serving":"成品约 300–500g（可等比放大）","time":"制作耗时","tags":["复刻料汁","凉拌"],"ingredients":[{"name":"配料名","amount":"如 25g 或 2勺"}],"steps":["步骤1","步骤2"],"additivePlan":[],"nutritionCheck":{"labelBasis":"每100g","labelSodiumMg":3200,"saltEquivalentG":8.1,"note":"按配方估算的钠/糖与标签的对照说明"},"confidence":"high|medium|low","caveats":["需要用户注意的点"]}';
    }
    $lines = [
        '你是中餐与调味品配方研发顾问。用户拍了一款市售调味料/料汁的瓶身标签，下面是从标签识别出的配料表和营养成分表（有些数据可能缺失）。',
        '本次要出的版本：' . $mode['label'] . ' —— ' . $mode['brief'] . '。请按这个版本的要求反推配方，并认真核对营养约束。',
        '菜名 name 末尾括号里的字统一写「（AI反推复刻）」，不要在菜名里写“家庭厨房版”或“工厂版”。',
        '原始标签数据：',
        json_encode($label, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        '只输出一个 JSON 对象，不要任何解释文字、不要 markdown 代码块。',
        'JSON 结构固定为：',
        $schema,
        '规则：',
    ];
    foreach ($rules as $rule) $lines[] = $rule;
    $lines[] = '7. 只输出 JSON。';
    return implode("\n", $lines);
}

function text_or_empty($value, int $max = 300): string {
    return is_string($value) ? mb_substr(trim($value), 0, $max) : '';
}

// 和 JS 的 numberOrNull 保持一致：非数字串剥掉杂字符，'' 算 0，算不出（NaN）才返回 null。
function number_or_null($value): ?float {
    if (is_int($value) || is_float($value)) {
        $num = (float)$value;
        return is_finite($num) ? $num : null;
    }
    if ($value === null) {
        // JS：String(undefined/null→'') → Number('') = 0
        return 0.0;
    }
    $s = (string)preg_replace('~[^\d.-]~', '', (string)$value);
    if ($s === '') return 0.0;
    if (!preg_match('~^-?(\d+(\.\d*)?|\.\d+)$~', $s)) return null;
    $num = (float)$s;
    return is_finite($num) ? $num : null;
}

function normalize_label($raw): array {
    $source = is_array($raw) ? $raw : [];
    $product = (isset($source['product']) && is_array($source['product'])) ? $source['product'] : [];
    $nutrition = (isset($source['nutrition']) && is_array($source['nutrition'])) ? $source['nutrition'] : [];
    $list = function ($value, int $max = 60) {
        if (!is_array($value)) return [];
        $out = [];
        foreach ($value as $item) {
            $t = text_or_empty((string)($item ?? ''), 120);
            if ($t !== '') $out[] = $t;
        }
        return array_slice($out, 0, $max);
    };
    return [
        'product' => [
            'name' => text_or_empty($product['name'] ?? '', 60),
            'netContent' => text_or_empty($product['netContent'] ?? '', 40),
            'manufacturer' => text_or_empty($product['manufacturer'] ?? '', 80),
        ],
        'ingredients' => $list($source['ingredients'] ?? null, 60),
        'additives' => $list($source['additives'] ?? null, 40),
        'allergens' => $list($source['allergens'] ?? null, 20),
        'nutrition' => [
            'basis' => text_or_empty($nutrition['basis'] ?? '', 40),
            'energyKj' => number_or_null($nutrition['energyKj'] ?? null),
            'proteinG' => number_or_null($nutrition['proteinG'] ?? null),
            'fatG' => number_or_null($nutrition['fatG'] ?? null),
            'carbsG' => number_or_null($nutrition['carbsG'] ?? null),
            'sodiumMg' => number_or_null($nutrition['sodiumMg'] ?? null),
            'sugarG' => number_or_null($nutrition['sugarG'] ?? null),
        ],
        'claims' => $list($source['claims'] ?? null, 10),
        'rawText' => text_or_empty($source['rawText'] ?? '', 3000),
    ];
}

function normalize_formula($raw): array {
    $source = is_array($raw) ? $raw : [];
    $ingredients = [];
    if (is_array($source['ingredients'] ?? null)) {
        foreach (array_slice($source['ingredients'], 0, 40) as $item) {
            $name = text_or_empty(is_array($item) ? ($item['name'] ?? null) : null, 40);
            if ($name === '') continue;
            $ingredients[] = ['name' => $name, 'amount' => text_or_empty(is_array($item) ? ($item['amount'] ?? null) : null, 40)];
        }
    }
    $steps = [];
    if (is_array($source['steps'] ?? null)) {
        foreach ($source['steps'] as $step) {
            $s = text_or_empty((string)($step ?? ''), 300);
            if ($s !== '') $steps[] = $s;
        }
        $steps = array_slice($steps, 0, 30);
    }
    $additivePlan = [];
    if (is_array($source['additivePlan'] ?? null)) {
        foreach (array_slice($source['additivePlan'], 0, 20) as $item) {
            if (!is_array($item)) continue;
            $name = text_or_empty($item['name'] ?? null, 60);
            if ($name === '') continue;
            $additivePlan[] = [
                'name' => $name,
                'role' => text_or_empty($item['role'] ?? null, 80),
                'homeAlternative' => text_or_empty($item['homeAlternative'] ?? null, 140),
            ];
        }
    }
    $check = (isset($source['nutritionCheck']) && is_array($source['nutritionCheck'])) ? $source['nutritionCheck'] : null;
    $caveats = [];
    if (is_array($source['caveats'] ?? null)) {
        foreach ($source['caveats'] as $item) {
            $c = text_or_empty((string)($item ?? ''), 160);
            if ($c !== '') $caveats[] = $c;
        }
        $caveats = array_slice($caveats, 0, 10);
    }
    $tags = [];
    if (is_array($source['tags'] ?? null)) {
        foreach ($source['tags'] as $tag) {
            $t = text_or_empty((string)($tag ?? ''), 20);
            if ($t !== '') $tags[] = $t;
        }
        $tags = array_slice($tags, 0, 6);
    }
    $confidence = in_array($source['confidence'] ?? '', ['high', 'medium', 'low'], true) ? $source['confidence'] : 'medium';
    return [
        'name' => text_or_empty($source['name'] ?? '', 60),
        'desc' => text_or_empty($source['desc'] ?? '', 200),
        'serving' => text_or_empty($source['serving'] ?? '', 40),
        'time' => text_or_empty($source['time'] ?? '', 40),
        'tags' => $tags,
        'ingredients' => $ingredients,
        'steps' => $steps,
        'additivePlan' => $additivePlan,
        'nutritionCheck' => $check ? [
            'labelBasis' => text_or_empty($check['labelBasis'] ?? '', 40),
            'labelSodiumMg' => number_or_null($check['labelSodiumMg'] ?? null),
            'saltEquivalentG' => number_or_null($check['saltEquivalentG'] ?? null),
            'note' => text_or_empty($check['note'] ?? '', 400),
        ] : null,
        'confidence' => $confidence,
        'caveats' => $caveats,
    ];
}

function ai_formula(array $user): void {
    $key = ai_api_key();
    if ($key === '') {
        notify_ai_quota_admins($user, '配料表复刻', 'expired', 'AI 密钥未配置');
        respond_json(['error' => 'AI 识别到期啦', 'code' => 'expired'], 402);
    }
    $limits = limits_of();
    $gate = throttle('ai:' . $user['id'], (int)$limits['ai'], ZHUOJI_LIMIT_WINDOWS['ai']);
    if (!$gate['ok']) {
        notify_ai_quota_admins($user, '配料表复刻', 'quota', '今日识别次数达到上限');
        respond_json(['error' => '今天的识别次数用完了，明天再来', 'code' => 'quota'], 429);
    }

    $body = input_json() ?? [];
    // 配方版本：home 家庭厨房版（不含添加剂）/ factory 工厂版（1:1 复刻含添加剂）。
    $version = isset(ZHUOJI_FORMULA_VERSIONS[$body['version'] ?? '']) ? (string)$body['version'] : 'home';
    $versionInfo = ZHUOJI_FORMULA_VERSIONS[$version];
    $rawImages = is_array($body['images'] ?? null) ? $body['images'] : [];
    if (!$rawImages) respond_json(['error' => '先拍一张配料表照片'], 400);
    if (count($rawImages) > 3) respond_json(['error' => '最多 3 张照片：配料表、营养成分表、净含量'], 400);
    $images = [];
    foreach ($rawImages as $item) {
        $data = strip_data_url(is_string($item) ? $item : ($item['image'] ?? null));
        if ($data === '' || strlen($data) < 200) respond_json(['error' => '照片内容为空'], 400);
        if (strlen($data) > 6 * 1024 * 1024) respond_json(['error' => '照片太大，请换一张'], 413);
        $mime = (is_array($item) && isset($item['mime']) && is_string($item['mime']) && preg_match('~^image/~', $item['mime'])) ? $item['mime'] : 'image/jpeg';
        $images[] = 'data:' . $mime . ';base64,' . $data;
    }

    // 第一步：Pro 读标签（只读结构化提取）。
    try {
        $pro = call_ark_chat($key, ZHUOJI_ARK_MODEL, label_extract_prompt(), $images, [
            'timeoutMs' => 70000, 'maxTokens' => 2200, 'temperature' => 0.1,
        ]);
    } catch (AiFail $e) {
        if ($e->aiCode === 'expired') notify_ai_quota_admins($user, '配料表复刻', 'expired', $e->getMessage());
        respond_json(['error' => $e->getMessage() !== '' ? $e->getMessage() : '标签识别失败', 'code' => $e->aiCode], $e->aiStatus);
    }
    $proUsage = $pro['usage'];
    $labelRaw = $pro['data'];
    record_ai_usage($user, is_array($proUsage) ? $proUsage : null, ZHUOJI_ARK_MODEL);
    $label = normalize_label($labelRaw);
    if (!$label['ingredients'] && $label['rawText'] === '' && $label['nutrition']['basis'] === '' && $label['product']['name'] === '') {
        respond_json(['error' => '这张照片里没认出配料表或营养成分表，换一张清楚点的试试', 'code' => 'empty'], 422);
    }

    // 第二步：Lite 反推配方并复核，不读图。
    try {
        $lite = call_ark_chat($key, ZHUOJI_LITE_MODEL, formula_review_prompt($label, $version), [], [
            'timeoutMs' => 60000, 'maxTokens' => 2800, 'temperature' => 0.2,
        ]);
    } catch (AiFail $e) {
        if ($e->aiCode === 'expired') notify_ai_quota_admins($user, '配料表复刻', 'expired', $e->getMessage());
        respond_json(['error' => $e->getMessage() !== '' ? $e->getMessage() : '复核模型没给出结果，稍后再试', 'code' => $e->aiCode], $e->aiStatus);
    }
    $liteUsage = $lite['usage'];
    record_ai_usage($user, is_array($liteUsage) ? $liteUsage : null, ZHUOJI_LITE_MODEL);

    $formula = normalize_formula($lite['data']);
    // 菜名统一以「（AI反推复刻）」结尾：剥掉旧的复刻后缀再补标准后缀。
    $stripSuffix = fn(string $name): string => trim((string)preg_replace('/（[^（）]*(?:复刻|AI反推)[^（）]*）\s*$/u', '', $name));
    $baseName = $stripSuffix($formula['name']);
    if ($baseName === '') $baseName = $stripSuffix($label['product']['name']);
    if ($baseName === '' && $label['product']['name'] !== '') $baseName = trim($label['product']['name']);
    $formula['name'] = ($baseName !== '' ? $baseName : '料汁') . '（AI反推复刻）';
    if ($label['nutrition']['sodiumMg'] !== null) {
        $salt = round($label['nutrition']['sodiumMg'] * 2.54 / 1000, 1);
        if (!$formula['nutritionCheck']) {
            $formula['nutritionCheck'] = [
                'labelBasis' => $label['nutrition']['basis'],
                'labelSodiumMg' => $label['nutrition']['sodiumMg'],
                'saltEquivalentG' => $salt,
                'note' => '',
            ];
        } else {
            // 标签上的钠是权威值，复核模型转述容易抄错，统一用识别出的原始数值。
            $formula['nutritionCheck']['labelSodiumMg'] = $label['nutrition']['sodiumMg'];
            $formula['nutritionCheck']['saltEquivalentG'] = $salt;
            if ($formula['nutritionCheck']['labelBasis'] === '') $formula['nutritionCheck']['labelBasis'] = $label['nutrition']['basis'];
        }
    }
    if ($formula['name'] === '' && !$formula['ingredients'] && !$formula['steps']) {
        respond_json(['error' => '没整理出可用配方，换一张清楚点的标签照片试试', 'code' => 'empty'], 422);
    }

    $sumUsage = fn($a, $b): array => [
        'prompt_tokens' => (int)($a['prompt_tokens'] ?? 0) + (int)($b['prompt_tokens'] ?? 0),
        'completion_tokens' => (int)($a['completion_tokens'] ?? 0) + (int)($b['completion_tokens'] ?? 0),
        'total_tokens' => (int)($a['total_tokens'] ?? 0) + (int)($b['total_tokens'] ?? 0),
    ];
    $totalUsage = $sumUsage(is_array($proUsage) ? $proUsage : [], is_array($liteUsage) ? $liteUsage : []);
    audit($user, 'ai.formula', '', $versionInfo['label'] . ' · Pro ' . (int)($proUsage['total_tokens'] ?? 0) . ' + Lite ' . (int)($liteUsage['total_tokens'] ?? 0) . ' token');

    respond_json([
        'ok' => true,
        'version' => $version,
        'versionLabel' => $versionInfo['label'],
        'model' => ['pro' => ZHUOJI_ARK_MODEL, 'lite' => ZHUOJI_LITE_MODEL],
        'usage' => ['pro' => $proUsage, 'lite' => $liteUsage, 'total' => $totalUsage],
        'label' => $label,
        'recipe' => [
            'name' => $formula['name'],
            'desc' => $formula['desc'],
            'serving' => $formula['serving'],
            'time' => $formula['time'],
            'tags' => $formula['tags'],
            'ingredients' => $formula['ingredients'],
            'steps' => $formula['steps'],
        ],
        'formula' => [
            'additivePlan' => $formula['additivePlan'],
            'nutritionCheck' => $formula['nutritionCheck'],
            'confidence' => $formula['confidence'],
            'caveats' => $formula['caveats'],
        ],
        'warnings' => $formula['caveats'],
    ]);
}

// ── AI 配图（Seedream） ─────────────────────────────────
// 无图菜谱生成封面，存进现有照片存储（分片表），记在 recipes.ai_cover；
// 用户自己上传的照片永远优先，AI 图只在 image_ids 为空时兜底。
function cover_prompt(array $recipe): string {
    $titleRaw = (string)($recipe['title'] ?? '');
    $title = trim($titleRaw !== '' ? $titleRaw : '家常菜');
    $ingredients = [];
    $parsedIngredients = parse_json_val($recipe['ingredients'] ?? '[]', []);
    if (is_array($parsedIngredients)) {
        foreach ($parsedIngredients as $item) {
            if (is_array($item) && !empty($item['name'])) $ingredients[] = trim((string)$item['name']);
        }
    }
    $ingredients = array_slice(array_values(array_filter($ingredients, fn($n) => $n !== '')), 0, 6);
    $tags = [];
    $parsedTags = parse_json_val($recipe['tags'] ?? '[]', []);
    if (is_array($parsedTags)) {
        foreach ($parsedTags as $tag) $tags[] = trim((string)$tag);
    }
    $tags = array_slice(array_values(array_filter($tags, fn($t) => $t !== '')), 0, 4);

    $isSauce = (bool)preg_match('/汁|酱|料|油|醋|露|膏|调味/', $title);
    $isSoup = (bool)preg_match('/汤|羹|粥|锅|炖/', $title);
    $isSweet = (bool)preg_match('/糕|饼|酥|糖|甜品|布丁|蛋挞|点心/', $title);
    if ($isSauce) {
        $vessel = '装在一只小瓷碗或玻璃小碗里，旁边放一把木勺';
    } elseif ($isSoup) {
        $vessel = '盛在一只粗陶汤碗里';
    } elseif ($isSweet) {
        $vessel = '摆在一只素色陶瓷小碟里';
    } else {
        $vessel = '盛在一只质朴的陶瓷盘里';
    }
    $lines = ['一张真实的中式家常美食摄影照片，主体是「' . $title . '」。'];
    if ($ingredients) $lines[] = '主要食材有：' . implode('、', $ingredients) . '。';
    if ($tags) $lines[] = '风格关键词：' . implode('、', $tags) . '。';
    $lines[] = $vessel . '，自然窗光，暖色调，45 度俯拍，食物色泽自然诱人，背景是简洁的木质餐桌，画面干净有食欲，主体清晰。';
    $lines[] = '画面中不要出现任何文字、字母、水印、标签、logo、人物或手，正方形 1:1 构图。';
    return implode('', $lines);
}

function generate_recipe_cover(array $user, string $recipeId, array $opts = []): void {
    $apiKey = ai_api_key();
    if ($apiKey === '') respond_json(['error' => 'AI 识别到期啦，续上之后就能继续生成配图', 'code' => 'expired'], 402);
    $site = read_settings();
    if (!$site['aiCoverEnabled']) respond_json(['error' => 'AI 配图已停用'], 403);
    $row = db_one('SELECT * FROM recipes WHERE id = ? AND deleted = 0', [$recipeId]);
    if (!$row) respond_json(['error' => '没有这道菜'], 404);
    $admin = !empty($opts['admin']);
    if (!$admin && ($row['author_id'] ?? '') !== '' && $row['author_id'] !== $user['id']) respond_json(['error' => '只有作者能生成配图'], 403);
    $realImages = parse_json_val($row['image_ids'] ?? '[]', []);
    if (is_array($realImages) && $realImages) respond_json(['error' => '这道菜已经有照片了，不需要 AI 配图'], 409);
    $model = ZHUOJI_SEEDREAM_MODELS[$site['imageModel']] ?? ZHUOJI_SEEDREAM_MODELS[ZHUOJI_DEFAULT_IMAGE_MODEL];
    if (!empty($row['ai_cover']) && empty($opts['allowRegenerate'])) {
        respond_json(['ok' => true, 'skipped' => true, 'recipe' => to_recipe($row), 'model' => $model['id'], 'label' => $model['label']]);
    }

    $payload = [
        'model' => $model['model'],
        'prompt' => cover_prompt($row),
        'size' => '1K',
        'response_format' => 'url',
        'watermark' => false,
    ];
    $resp = curl_json(ZHUOJI_ARK_IMAGE_URL, $payload, ['content-type: application/json', 'authorization: Bearer ' . $apiKey], 90000);
    if ($resp['timeout']) respond_json(['error' => '生成配图超时了，稍后再试', 'code' => 'timeout'], 504);
    if ($resp['error'] !== '') respond_json(['error' => '连不上配图服务，稍后再试', 'code' => 'network'], 502);

    if ($resp['status'] < 200 || $resp['status'] >= 300) {
        $detail = substr($resp['body'], 0, 300);
        $error = '生成配图失败，稍后再试';
        if (preg_match('~retir|ModelNotOpen|not activated|未开通|下线~i', $detail)) {
            $error = '这个配图模型暂时不可用（方舟提示未开通或已下线），请到 AI 与额度切换模型';
        } elseif (preg_match('~AccountOverdue|InsufficientBalance|QuotaExceeded|LimitExceeded|余额|额度~i', $detail)) {
            $error = 'AI 配图额度用完或账户余额不足，暂时不能生成';
        } elseif (preg_match('~InvalidApiKey|Authentication|Unauthorized~i', $detail)) {
            $error = 'AI 识别到期啦，续上之后就能继续生成配图';
        }
        respond_json(['error' => $error, 'code' => 'upstream', 'status' => $resp['status'], 'detail' => $detail], $resp['status'] === 401 ? 402 : 502);
    }

    $data = json_decode($resp['body'], true);
    $first = (is_array($data) && isset($data['data'][0]) && is_array($data['data'][0])) ? $data['data'][0] : null;
    if (!$first) respond_json(['error' => '配图服务没有返回图片', 'code' => 'empty'], 502);

    $bytes = '';
    $type = 'image/jpeg';
    if (!empty($first['b64_json'])) {
        $decoded = base64_decode((string)$first['b64_json'], true);
        if ($decoded === false) respond_json(['error' => '配图下载失败，稍后再试', 'code' => 'upstream'], 502);
        $bytes = $decoded;
    } elseif (!empty($first['url'])) {
        $download = curl_bin((string)$first['url'], [], 60000);
        if ($download['error'] !== '') respond_json(['error' => '配图下载失败，稍后再试', 'code' => 'upstream'], 502);
        $type = $download['mime'] !== '' ? $download['mime'] : 'image/jpeg';
        $bytes = $download['data'];
    }
    if ($bytes === '') respond_json(['error' => '配图服务没有返回图片', 'code' => 'empty'], 502);
    if (strlen($bytes) > 12 * 1024 * 1024) respond_json(['error' => '生成的图片太大了', 'code' => 'upstream'], 502);

    $key = 'ai' . new_photo_key();
    try {
        store_photo_chunks(db(), $key, 'full', $type, $bytes);
    } catch (Throwable $e) {
        error_log('[ai-cover] 存图失败 ' . $e->getMessage());
        respond_json(['error' => '生成好了但存图失败，稍后再试'], 500);
    }
    $coverUrl = request_origin_url() . '/api/photos/' . $key;
    db_run('UPDATE recipes SET ai_cover = ? WHERE id = ?', [$coverUrl, $recipeId]);
    try {
        db_run('INSERT INTO ai_image_usage (id, model, recipe_id, created_at) VALUES (?,?,?,?)', ['img_' . new_uuid(), $model['id'], $recipeId, now_ms()]);
    } catch (Throwable $e) {
        error_log('[ai-cover] 记录用量失败 ' . $e->getMessage());
    }
    audit($user, 'ai.cover', (string)($row['title'] ?? '') !== '' ? $row['title'] : $recipeId, $model['label']);
    $updated = db_one('SELECT * FROM recipes WHERE id = ?', [$recipeId]);
    respond_json(['ok' => true, 'recipe' => to_recipe($updated ?: $row), 'model' => $model['id'], 'label' => $model['label']]);
}

// 前端把 AI 封面压成小图后传回来，换一个新 key 替换原图（避开旧图缓存）。
function optimize_recipe_cover(array $user, string $recipeId): void {
    $row = db_one('SELECT * FROM recipes WHERE id = ? AND deleted = 0', [$recipeId]);
    if (!$row) respond_json(['error' => '没有这道菜'], 404);
    if (!is_admin($user) && ($row['author_id'] ?? '') !== '' && $row['author_id'] !== $user['id']) respond_json(['error' => '只有作者能处理配图'], 403);
    if (!preg_match('~/api/photos/([a-zA-Z0-9]+)~', (string)($row['ai_cover'] ?? ''), $m)) respond_json(['error' => '没有可优化的配图'], 400);
    $bytes = (string)file_get_contents('php://input');
    if ($bytes === '' || strlen($bytes) > 2 * 1024 * 1024) respond_json(['error' => '图片太大'], 413);
    $type = request_header('content-type');
    if ($type === '') $type = 'image/jpeg';
    $key = 'ai' . new_photo_key();
    store_photo_chunks(db(), $key, 'full', $type, $bytes);
    $coverUrl = request_origin_url() . '/api/photos/' . $key;
    $oldKey = $m[1];
    db_tx(function (PDO $pdo) use ($recipeId, $coverUrl, $oldKey) {
        $pdo->prepare('UPDATE recipes SET ai_cover = ? WHERE id = ?')->execute([$coverUrl, $recipeId]);
        $pdo->prepare('DELETE FROM photo_chunks WHERE `key` = ?')->execute([$oldKey]);
        $pdo->prepare('DELETE FROM photo_meta WHERE `key` = ?')->execute([$oldKey]);
    });
    $updated = db_one('SELECT * FROM recipes WHERE id = ?', [$recipeId]);
    respond_json(['ok' => true, 'recipe' => to_recipe($updated ?: $row)]);
}

function ai_image_quota(): array {
    $counts = [];
    try {
        foreach (db_all('SELECT model, COUNT(*) AS n FROM ai_image_usage GROUP BY model') as $r) {
            $counts[(string)$r['model']] = (int)$r['n'];
        }
    } catch (Throwable $e) {
        $counts = [];
    }
    $site = read_settings();
    $models = [];
    foreach (ZHUOJI_SEEDREAM_MODELS as $item) {
        $used = $counts[$item['id']] ?? 0;
        $freeTotal = (int)($item['freeTotal'] ?? 0);
        $freeRemaining = $freeTotal ? max(0, $freeTotal - $used) : 0;
        $billable = $freeTotal ? max(0, $used - $freeTotal) : $used;
        $unitCost = (float)($item['unitCost'] ?? 0);
        $models[] = [
            'id' => $item['id'],
            'label' => $item['label'],
            'model' => $item['model'],
            'used' => $used,
            'freeTotal' => $freeTotal,
            'freeRemaining' => $freeRemaining,
            'billable' => $billable,
            'unitCost' => $unitCost,
            'cost' => round($billable * $unitCost, 4),
            'price' => $item['price'],
        ];
    }
    return ['imageModel' => $site['imageModel'], 'models' => $models];
}

function admin_ai_covers(): void {
    $site = read_settings();
    $rows = db_all('SELECT id, title, ai_cover, updated_at FROM recipes WHERE deleted = 0 AND JSON_LENGTH(image_ids) = 0 ORDER BY updated_at DESC LIMIT 300');
    $items = [];
    foreach ($rows as $row) {
        $items[] = [
            'id' => $row['id'],
            'title' => ($row['title'] ?? '') !== '' ? $row['title'] : '未命名菜谱',
            'hasCover' => !empty($row['ai_cover']),
        ];
    }
    $missing = 0;
    $covered = 0;
    foreach ($items as $item) {
        if ($item['hasCover']) $covered++;
        else $missing++;
    }
    $modelsList = [];
    foreach (ZHUOJI_SEEDREAM_MODELS as $item) $modelsList[] = ['id' => $item['id'], 'label' => $item['label']];
    respond_json([
        'model' => $site['imageModel'],
        'aiCoverEnabled' => $site['aiCoverEnabled'],
        'models' => $modelsList,
        'quota' => ai_image_quota(),
        'items' => $items,
        'total' => count($items),
        'missing' => $missing,
        'covered' => $covered,
    ]);
}

function admin_generate_cover(array $user): void {
    $body = input_json() ?? [];
    // JS：str(body.recipeId || body.id, 80) —— recipeId 为空串时也要落到 id。
    $recipeId = trim(str_val($body['recipeId'] ?? '', 80));
    if ($recipeId === '') $recipeId = trim(str_val($body['id'] ?? '', 80));
    if ($recipeId === '') respond_json(['error' => '没有指定菜谱'], 400);
    generate_recipe_cover($user, $recipeId, [
        'admin' => true,
        'allowRegenerate' => !empty($body['force']),
    ]);
}

// ── 火山方账单（余额） ──────────────────────────────────
// 方舟的 Key 查不了余额，要走火山引擎账单接口：AK/SK 做 HMAC-SHA256 签名。
function volc_sign(string $action, string $ak, string $sk, string $payload = '', array $extra = []): array {
    $iso = gmdate('Ymd\THis') . 'Z';
    $date = substr($iso, 0, 8);
    $params = $extra + ['Action' => $action, 'Version' => ZHUOJI_VOLC_VERSION];
    ksort($params);
    $pairs = [];
    foreach ($params as $k => $v) $pairs[] = rawurlencode((string)$k) . '=' . rawurlencode((string)$v);
    $query = implode('&', $pairs);
    $bodyHash = sha256_hex($payload);
    $signedHeaders = 'content-type;host;x-content-sha256;x-date';
    $canonicalHeaders =
        "content-type:application/x-www-form-urlencoded\n"
        . 'host:' . ZHUOJI_VOLC_HOST . "\n"
        . 'x-content-sha256:' . $bodyHash . "\n"
        . 'x-date:' . $iso . "\n";
    // 头和签名之间那一行是空的，火山和 AWS 的规范一样，别省。
    $canonicalRequest = "POST\n/\n" . $query . "\n" . $canonicalHeaders . "\n" . $signedHeaders . "\n" . $bodyHash;
    $scope = $date . '/' . ZHUOJI_VOLC_REGION . '/' . ZHUOJI_VOLC_SERVICE . '/request';
    $stringToSign = "HMAC-SHA256\n" . $iso . "\n" . $scope . "\n" . sha256_hex($canonicalRequest);
    $key = hash_hmac('sha256', $date, $sk, true);
    $key = hash_hmac('sha256', ZHUOJI_VOLC_REGION, $key, true);
    $key = hash_hmac('sha256', ZHUOJI_VOLC_SERVICE, $key, true);
    $key = hash_hmac('sha256', 'request', $key, true);
    $signature = hash_hmac('sha256', $stringToSign, $key);
    return [
        'url' => 'https://' . ZHUOJI_VOLC_HOST . '/?' . $query,
        'headers' => [
            'content-type: application/x-www-form-urlencoded',
            'x-content-sha256: ' . $bodyHash,
            'x-date: ' . $iso,
            'authorization: HMAC-SHA256 Credential=' . $ak . '/' . $scope . ', SignedHeaders=' . $signedHeaders . ', Signature=' . $signature,
        ],
    ];
}

function volc_pick($value): ?float {
    if ($value === null) return null;
    if (is_int($value) || is_float($value)) return (float)$value;
    if (is_bool($value)) return $value ? 1.0 : 0.0;
    $s = trim((string)$value);
    if ($s === '') return 0.0;
    if (!is_numeric($s)) return null;
    return (float)$s;
}

function query_balance(string $ak, string $sk): array {
    $signed = volc_sign('QueryBalanceAcct', $ak, $sk);
    $ch = curl_init($signed['url']);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => '',
        CURLOPT_HTTPHEADER => $signed['headers'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT_MS => 5000,
        CURLOPT_TIMEOUT_MS => 10000,
    ]);
    $body = curl_exec($ch);
    $errno = curl_errno($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if ($errno !== 0 || $body === false) throw ai_fail('账单接口连不上', 'network', 502);
    $data = json_decode((string)$body, true);
    $ok = $status >= 200 && $status < 300 && is_array($data) && !empty($data['Result']);
    if (!$ok) {
        $detail = is_array($data) ? ($data['ResponseMetadata']['Error'] ?? $data) : [];
        $message = is_array($detail) ? (string)($detail['Message'] ?? ($detail['message'] ?? '')) : '';
        throw ai_fail($message !== '' ? $message : '账单接口返回 ' . $status, 'upstream', 502);
    }
    $r = $data['Result'];
    return [
        'available' => volc_pick($r['AvailableBalance'] ?? null),
        'cash' => volc_pick($r['CashBalance'] ?? null),
        'arrears' => volc_pick($r['ArrearsBalance'] ?? null),
        'freeze' => volc_pick($r['FreezeAmount'] ?? null),
        'account' => (string)($r['AccountID'] ?? ''),
        'at' => now_ms(),
    ];
}

// ── 用量记账与额度 ──────────────────────────────────────
function record_ai_usage(array $user, $usage, string $model = ZHUOJI_ARK_MODEL): void {
    if (!is_array($usage)) return;
    $prompt = (int)($usage['prompt_tokens'] ?? 0);
    $completion = (int)($usage['completion_tokens'] ?? 0);
    $total = isset($usage['total_tokens']) && $usage['total_tokens'] ? (int)$usage['total_tokens'] : $prompt + $completion;
    if (!$prompt && !$completion && !$total) return;
    try {
        db_run('INSERT INTO ai_usage (id, user_id, model, prompt_tokens, completion_tokens, total_tokens, created_at) VALUES (?,?,?,?,?,?,?)',
            [new_uuid(), $user['id'], $model, $prompt, $completion, $total, now_ms()]);
    } catch (Throwable $e) {
        // 记账失败不能连带识别失败，吞掉就是了。
    }
}

function usage_since(int $since, string $model = ''): array {
    $sql = 'SELECT COUNT(*) AS calls,
                   COALESCE(SUM(prompt_tokens), 0) AS prompt,
                   COALESCE(SUM(completion_tokens), 0) AS completion,
                   COALESCE(SUM(total_tokens), 0) AS total
            FROM ai_usage WHERE created_at >= ?' . ($model !== '' ? ' AND model = ?' : '');
    $params = $model !== '' ? [$since, $model] : [$since];
    $row = db_one($sql, $params) ?: [];
    return [
        'calls' => (int)($row['calls'] ?? 0),
        'prompt' => (int)($row['prompt'] ?? 0),
        'completion' => (int)($row['completion'] ?? 0),
        'total' => (int)($row['total'] ?? 0),
    ];
}

// 方舟每个模型给 50 万 token 免费额度，接口层拿不到，由管理员在设置里写基线。
function read_ai_baseline(string $key = 'ai_baseline'): array {
    try {
        $row = db_one('SELECT `value` FROM settings WHERE `key` = ?', [$key]);
        if (!$row) return [];
        $parsed = json_decode((string)$row['value'], true);
        return is_array($parsed) ? $parsed : [];
    } catch (Throwable $e) {
        return [];
    }
}

// 某个模型的免费额度：基线里记的历史已用 + ai_usage 里按模型逐条累计的用量。
function ai_free_quota(string $model, string $baselineKey): array {
    $baseline = read_ai_baseline($baselineKey);
    $all = usage_since(0, $model);
    $total = (int)($baseline['freeTotal'] ?? 0);
    $used = (int)($baseline['freeUsed'] ?? 0) + $all['total'];
    return [
        'baseline' => $baseline,
        'all' => $all,
        'free' => $total ? ['total' => $total, 'used' => $used, 'remaining' => max(0, $total - $used), 'at' => (int)($baseline['at'] ?? 0)] : null,
    ];
}

// 「今天」按北京时间算，不然凌晨那八小时会算错。
function ai_day_start_ms(): int {
    return intdiv(now_ms() + ZHUOJI_BEIJING_OFFSET, 86400000) * 86400000 - ZHUOJI_BEIJING_OFFSET;
}

function ai_month_start_ms(): int {
    $t = intdiv(now_ms() + ZHUOJI_BEIJING_OFFSET, 1000);
    $y = (int)gmdate('Y', $t);
    $m = (int)gmdate('n', $t);
    return (int)(gmmktime(0, 0, 0, $m, 1, $y) * 1000) - ZHUOJI_BEIJING_OFFSET;
}

// 按本地记账 token 估算某个文本模型的花费；免费额度先抵扣剩余免费量，超出部分按输入/输出单价计费。
function ai_token_cost(array $usage, array $price, int $freeBefore): array {
    $prompt = (int)($usage['prompt'] ?? 0);
    $completion = (int)($usage['completion'] ?? 0);
    $total = (int)($usage['total'] ?? ($prompt + $completion));
    if ($total <= 0) $total = $prompt + $completion;
    $paid = max(0, $total - max(0, $freeBefore));
    $paidPrompt = 0;
    $paidCompletion = 0;
    if ($total > 0 && $paid > 0) {
        $ratio = $paid / $total;
        $paidPrompt = (int)round($prompt * $ratio);
        $paidCompletion = max(0, $paid - $paidPrompt);
        if ($paidCompletion > $completion) {
            $paidCompletion = $completion;
            $paidPrompt = max(0, $paid - $paidCompletion);
        }
    }
    $in = $paidPrompt * (float)($price['input'] ?? 0) / 1000000;
    $out = $paidCompletion * (float)($price['output'] ?? 0) / 1000000;
    return [
        'paidTokens' => $paid,
        'paidPrompt' => $paidPrompt,
        'paidCompletion' => $paidCompletion,
        'input' => round($in, 4),
        'output' => round($out, 4),
        'total' => round($in + $out, 4),
        'currency' => '元',
        'note' => '按本地记账 token 估算，以火山引擎实际账单为准',
    ];
}

// 返回各模型实时用量与估算花费（文本 Pro / Lite + 配图 Seedream 各档）。
function ai_billing_rows(): array {
    $dayStart = ai_day_start_ms();
    $monthStart = ai_month_start_ms();
    $proAll = usage_since(0, ZHUOJI_ARK_MODEL);
    $proToday = usage_since($dayStart, ZHUOJI_ARK_MODEL);
    $proMonth = usage_since($monthStart, ZHUOJI_ARK_MODEL);
    $proQuota = ai_free_quota(ZHUOJI_ARK_MODEL, 'ai_baseline');
    $liteAll = usage_since(0, ZHUOJI_LITE_MODEL);
    $liteToday = usage_since($dayStart, ZHUOJI_LITE_MODEL);
    $liteMonth = usage_since($monthStart, ZHUOJI_LITE_MODEL);
    $liteQuota = ai_free_quota(ZHUOJI_LITE_MODEL, 'ai_baseline_lite');
    $proFree = $proQuota['free'];
    $proBaseUsed = (int)($proQuota['baseline']['freeUsed'] ?? 0);
    $proFreeBefore = $proFree ? max(0, (int)$proFree['total'] - $proBaseUsed) : 0;
    $proCost = ai_token_cost($proAll, ZHUOJI_ARK_PRO_PRICE, $proFreeBefore);
    $liteFree = $liteQuota['free'];
    $liteBaseUsed = (int)($liteQuota['baseline']['freeUsed'] ?? 0);
    $liteFreeBefore = $liteFree ? max(0, (int)$liteFree['total'] - $liteBaseUsed) : 0;
    $liteCost = ai_token_cost($liteAll, ZHUOJI_LITE_PRICE, $liteFreeBefore);
    $rows = [
        [
            'id' => 'pro',
            'label' => '豆包 2.1 Pro',
            'kind' => 'text',
            'model' => ZHUOJI_ARK_MODEL,
            'free' => $proFree,
            'pricing' => ZHUOJI_ARK_PRO_PRICE,
            'usage' => ['today' => $proToday, 'month' => $proMonth, 'all' => $proAll],
            'cost' => $proCost,
            'baseline' => $proQuota['baseline'],
        ],
        [
            'id' => 'lite',
            'label' => '豆包 2.1 Lite（复核）',
            'kind' => 'text',
            'model' => ZHUOJI_LITE_MODEL,
            'free' => $liteFree,
            'pricing' => ZHUOJI_LITE_PRICE,
            'usage' => ['today' => $liteToday, 'month' => $liteMonth, 'all' => $liteAll],
            'cost' => $liteCost,
            'baseline' => $liteQuota['baseline'],
        ],
    ];
    foreach (ai_image_quota()['models'] as $im) {
        $freeTotal = (int)$im['freeTotal'];
        $used = (int)$im['used'];
        $rows[] = [
            'id' => $im['id'],
            'label' => $im['label'],
            'kind' => 'image',
            'model' => $im['model'],
            'free' => $freeTotal ? ['total' => $freeTotal, 'used' => $used, 'remaining' => max(0, $freeTotal - $used)] : null,
            'unitCost' => (float)$im['unitCost'],
            'usage' => ['count' => $used, 'month' => $used, 'today' => $used],
            'cost' => [
                'paidTokens' => (int)$im['billable'],
                'total' => (float)$im['cost'],
                'currency' => '元',
                'unitCost' => (float)$im['unitCost'],
                'note' => '按生成张数估算，以火山引擎实际账单为准',
            ],
            'price' => $im['price'],
        ];
    }
    return ['rows' => $rows, 'proQuota' => $proQuota, 'liteQuota' => $liteQuota, 'proToday' => $proToday, 'proMonth' => $proMonth, 'liteToday' => $liteToday, 'liteMonth' => $liteMonth, 'proAll' => $proAll, 'liteAll' => $liteAll, 'proCost' => $proCost, 'liteCost' => $liteCost];
}

function ai_quota(): void {
    $bill = ai_billing_rows();
    $proQuota = $bill['proQuota'];
    $liteQuota = $bill['liteQuota'];
    $today = $bill['proToday'];
    $month = $bill['proMonth'];
    $liteToday = $bill['liteToday'];
    $liteMonth = $bill['liteMonth'];
    $proAll = $bill['proAll'];
    $liteAll = $bill['liteAll'];
    $proCost = $bill['proCost'];
    $liteCost = $bill['liteCost'];
    $recentRows = db_all('SELECT prompt_tokens, completion_tokens, total_tokens, created_at FROM ai_usage WHERE model = ? ORDER BY created_at DESC LIMIT 10', [ZHUOJI_ARK_MODEL]);
    $limits = limits_of();
    $recent = [];
    foreach ($recentRows as $row) {
        $recent[] = [
            'at' => (int)($row['created_at'] ?? 0),
            'prompt' => (int)($row['prompt_tokens'] ?? 0),
            'completion' => (int)($row['completion_tokens'] ?? 0),
            'total' => (int)($row['total_tokens'] ?? 0),
        ];
    }

    $ak = env_value('VOLC_AK');
    $sk = env_value('VOLC_SK');
    $configured = $ak !== '' && $sk !== '';
    $balance = null;
    $error = '';
    if ($configured) {
        try {
            $balance = query_balance($ak, $sk);
        } catch (Throwable $failure) {
            $error = $failure->getMessage() !== '' ? $failure->getMessage() : '查不到余额';
        }
    }
    $inArrears = is_array($balance) && (((float)($balance['available'] ?? 0) < 0) || ((float)($balance['arrears'] ?? 0) > 0));
    $estimatedTotal = 0.0;
    foreach ($bill['rows'] as $row) {
        $estimatedTotal += (float)($row['cost']['total'] ?? 0);
    }

    respond_json([
        'enabled' => ai_api_key() !== '',
        'model' => ZHUOJI_ARK_MODEL,
        'endpoint' => ZHUOJI_ARK_ENDPOINT,
        'configured' => $configured,
        'akHint' => $configured ? substr($ak, 0, 4) . '****' . substr($ak, -4) : '',
        'balance' => $balance,
        'arrears' => $inArrears,
        'updatedAt' => now_ms(),
        'usage' => ['today' => $today, 'month' => $month, 'all' => $proAll],
        'pricing' => ZHUOJI_ARK_PRO_PRICE,
        'cost' => $proCost,
        'estimatedCostTotal' => round($estimatedTotal, 4),
        'baseline' => $proQuota['baseline'],
        'free' => $proQuota['free'],
        'lite' => [
            'model' => ZHUOJI_LITE_MODEL,
            'enabled' => true,
            'free' => $liteQuota['free'],
            'baseline' => $liteQuota['baseline'],
            'usage' => ['today' => $liteToday, 'month' => $liteMonth, 'all' => $liteAll],
            'pricing' => ZHUOJI_LITE_PRICE,
            'cost' => $liteCost,
        ],
        'models' => [
            'pro' => ['model' => ZHUOJI_ARK_MODEL, 'free' => $proQuota['free'], 'usage' => ['today' => $today, 'month' => $month, 'all' => $proAll], 'cost' => $proCost, 'pricing' => ZHUOJI_ARK_PRO_PRICE],
            'lite' => ['model' => ZHUOJI_LITE_MODEL, 'free' => $liteQuota['free'], 'usage' => ['today' => $liteToday, 'month' => $liteMonth, 'all' => $liteAll], 'pricing' => ZHUOJI_LITE_PRICE, 'cost' => $liteCost],
        ],
        'modelBills' => $bill['rows'],
        'recent' => $recent,
        'dailyLimit' => (int)$limits['ai'],
        'error' => $error,
    ]);
}

// 给前端看的「今天还能认几次」。只数 Pro 记录（一次操作算一次），和限流同一口径。
function ai_status(array $user): void {
    if (ai_api_key() === '') respond_json(['enabled' => false, 'model' => null]);
    $limits = limits_of();
    $dailyLimit = (int)($limits['ai'] ?? 0);
    $usedToday = 0;
    if ($user) {
        try {
            $row = db_one('SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = ? AND created_at >= ? AND model = ?', [$user['id'], ai_day_start_ms(), ZHUOJI_ARK_MODEL]);
            $usedToday = (int)($row['n'] ?? 0);
        } catch (Throwable $e) {
            // 数不出来就当没用过，别把状态接口弄成 500。
        }
    }
    $liteFree = null;
    try {
        $liteFree = ai_free_quota(ZHUOJI_LITE_MODEL, 'ai_baseline_lite')['free'];
    } catch (Throwable $e) {
        $liteFree = null;
    }
    respond_json([
        'enabled' => true,
        'model' => ZHUOJI_ARK_MODEL,
        'dailyLimit' => $dailyLimit,
        'usedToday' => $usedToday,
        'remaining' => $dailyLimit > 0 ? max(0, $dailyLimit - $usedToday) : null,
        'lite' => ['model' => ZHUOJI_LITE_MODEL, 'free' => $liteFree],
    ]);
}
