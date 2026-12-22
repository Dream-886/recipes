<?php
// 安装包下载镜像：/download/... 转发到 GitHub Release（与原来的 Worker downloadProxy 等价）。
declare(strict_types=1);

const ZH_GH_RELEASE = 'https://github.com/Dream-886/recipes/releases/download';

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if ($method !== 'GET' && $method !== 'HEAD') {
    http_response_code(404);
    exit('Not found');
}

$target = null;
$fallback = null;
$filename = '';
if ($path === '/download/android-latest.apk') {
    $target = ZH_GH_RELEASE . '/android-native-test/ZhuojiNative-android.apk';
    $fallback = ZH_GH_RELEASE . '/android-native-test/ZhuojiNative-android-debug.apk';
    $filename = 'ZhuojiNative-android-latest.apk';
} elseif ($path === '/download/ios-latest.ipa') {
    $target = ZH_GH_RELEASE . '/ios-native-test/ZhuojiNative-unsigned.ipa';
    $filename = 'ZhuojiNative-ios-latest.ipa';
} elseif (str_starts_with($path, '/download/android/')) {
    $name = rawurldecode(substr($path, strlen('/download/android/')));
    if (!preg_match('/^ZhuojiNative-[A-Za-z0-9._-]+\.apk$/', $name)) {
        http_response_code(404);
        exit('Not found');
    }
    $target = ZH_GH_RELEASE . '/android-native-test/' . $name;
    $filename = $name;
} elseif ($path === '/download/ios-admin-latest.ipa') {
    $target = ZH_GH_RELEASE . '/ios-admin-test/ZhuojiAdmin-unsigned.ipa';
    $filename = 'ZhuojiAdmin-ios-latest.ipa';
} elseif (str_starts_with($path, '/download/ios-admin/')) {
    $name = rawurldecode(substr($path, strlen('/download/ios-admin/')));
    if (!preg_match('/^ZhuojiAdmin-[A-Za-z0-9._-]+\.ipa$/', $name)) {
        http_response_code(404);
        exit('Not found');
    }
    $target = ZH_GH_RELEASE . '/ios-admin-test/' . $name;
    $filename = $name;
} elseif (str_starts_with($path, '/download/ios/')) {
    $name = rawurldecode(substr($path, strlen('/download/ios/')));
    if (!preg_match('/^ZhuojiNative-[A-Za-z0-9._-]+\.ipa$/', $name)) {
        http_response_code(404);
        exit('Not found');
    }
    $target = ZH_GH_RELEASE . '/ios-native-test/' . $name;
    $filename = $name;
} else {
    http_response_code(404);
    exit('Not found');
}

function zh_fetch_release(string $url): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS => 5,
        CURLOPT_CONNECTTIMEOUT => 15,
        CURLOPT_TIMEOUT => 180,
        CURLOPT_USERAGENT => 'Zhuoji-Download-Mirror/1.0',
        CURLOPT_HTTPHEADER => ['accept: */*'],
    ]);
    $body = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return [$status, is_string($body) ? $body : ''];
}

[$status, $body] = zh_fetch_release($target);
if (($status < 200 || $status >= 300) && $fallback) {
    [$status, $body] = zh_fetch_release($fallback);
}
if ($status < 200 || $status >= 300) {
    http_response_code(502);
    header('content-type: text/plain; charset=utf-8');
    header('cache-control: no-store');
    echo '安装包暂时取不到（上游 ' . $status . '），稍后再试';
    exit;
}
$isApk = str_ends_with(strtolower($filename), '.apk');
http_response_code(200);
header('content-type: ' . ($isApk ? 'application/vnd.android.package-archive' : 'application/octet-stream'));
header('content-disposition: attachment; filename="' . $filename . '"; filename*=UTF-8\'\'' . rawurlencode($filename));
header('cache-control: public, max-age=600');
header('x-content-type-options: nosniff');
header('content-length: ' . strlen($body));
if ($method === 'HEAD') exit;
echo $body;
exit;
