package cloud.aiyz.zhuoji.nativeapp.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.R
import cloud.aiyz.zhuoji.nativeapp.data.ApiException
import cloud.aiyz.zhuoji.nativeapp.data.AuthStore
import kotlinx.coroutines.launch

@Composable
fun LoginScreen() {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var showRecover by remember { mutableStateOf(false) }
    var mode by remember { mutableStateOf("login") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var nick by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var smsCode by remember { mutableStateOf("") }
    var codeSent by remember { mutableStateOf(false) }
    var codeSending by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var pendingRecoverCode by remember { mutableStateOf<String?>(null) }
    var pendingAuth by remember { mutableStateOf<org.json.JSONObject?>(null) }

    BackHandler(enabled = showRecover) { showRecover = false }

    AnimatedContent(
        targetState = showRecover,
        transitionSpec = {
            if (targetState) {
                (slideInHorizontally(tween(300)) { it } + fadeIn(tween(300))) togetherWith (slideOutHorizontally(tween(300)) { -it / 4 } + fadeOut(tween(300)))
            } else {
                (slideInHorizontally(tween(300)) { -it / 4 } + fadeIn(tween(300))) togetherWith (slideOutHorizontally(tween(300)) { it } + fadeOut(tween(300)))
            }
        },
        label = "recover"
    ) { recoverVisible ->
        if (!recoverVisible) {
            SkinBackground {
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Spacer(Modifier.height(48.dp))
                    Image(painterResource(R.mipmap.ic_launcher), contentDescription = "灼记", modifier = Modifier.size(76.dp).clip(RoundedCornerShape(18.dp)), contentScale = ContentScale.Crop)
                    Text("灼记", color = skin.ink, fontSize = 36.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, modifier = Modifier.padding(top = 14.dp))
                    Text("百味配方\n一同共享", color = skin.muted, fontSize = 13.sp, fontWeight = FontWeight.Medium, textAlign = TextAlign.Center, lineHeight = 19.sp, modifier = Modifier.padding(top = 6.dp))

                    // 登录 / 注册切换
                    Row(
                        Modifier.fillMaxWidth().padding(top = 26.dp).background(skin.deep, RoundedCornerShape(14.dp)).padding(4.dp),
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        listOf("login" to "登录", "register" to "注册", "phone" to "手机号").forEach { (key, label) ->
                            val on = mode == key
                            PressBox(onClick = { mode = key; error = "" }, modifier = Modifier.weight(1f), pressedScale = 0.985f) {
                                Box(
                                    Modifier.fillMaxWidth().height(36.dp).background(if (on) skin.card else Color.Transparent, RoundedCornerShape(10.dp)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(label, color = if (on) skin.ink else skin.muted, fontSize = 14.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal)
                                }
                            }
                        }
                    }

                    Column(Modifier.padding(top = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        if (mode == "phone") {
                            ZField(label = "手机号", value = phone, onValueChange = { phone = it }, placeholder = "11 位手机号")
                            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                ZField(label = "验证码", value = smsCode, onValueChange = { smsCode = it }, placeholder = "6 位验证码", modifier = Modifier.weight(1f))
                                PressBox(onClick = {
                                    if (codeSending) return@PressBox
                                    val p = phone.trim()
                                    if (p.length != 11) { error = "请填 11 位手机号"; return@PressBox }
                                    error = ""; codeSending = true
                                    scope.launch {
                                        try { AuthStore.phoneSendCode(p, "login"); codeSent = true; toast("验证码已发送") }
                                        catch (e: ApiException) { error = e.message ?: "验证码发送失败" }
                                        catch (e: Exception) { error = "验证码发送失败，稍后再试" }
                                        codeSending = false
                                    }
                                }, pressedScale = 0.95f) {
                                    Text(if (codeSending) "发送中…" else if (codeSent) "重新获取" else "获取验证码", color = skin.onAccent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.height(48.dp).background(skin.accent, RoundedCornerShape(12.dp)).padding(horizontal = 14.dp, vertical = 14.dp))
                                }
                            }
                            if (codeSent) Text("验证码已发送，10 分钟内有效", color = skin.muted, fontSize = 12.sp)
                            if (AuthStore.regMode == "code") {
                                ZField(label = "邀请码", value = code, onValueChange = { code = it }, placeholder = "首次用手机号注册需要邀请码")
                            }
                        } else {
                            ZField(label = "用户名", value = username, onValueChange = { username = it }, placeholder = "你的用户名")
                            if (mode == "register") {
                                ZField(label = "昵称（可不填）", value = nick, onValueChange = { nick = it }, placeholder = "别人看到的名字")
                            }
                            ZField(label = "密码", value = password, onValueChange = { password = it }, placeholder = "你的密码")
                            if (mode == "register" && AuthStore.regMode == "code") {
                                ZField(label = "邀请码", value = code, onValueChange = { code = it }, placeholder = "输入邀请码")
                            }
                        }
                    }

                    if (error.isNotEmpty()) {
                        Text(error, color = skin.danger, fontSize = 13.sp, modifier = Modifier.fillMaxWidth().padding(top = 12.dp))
                    }
                    PrimaryButton(
                        text = if (mode == "login") "登录" else if (mode == "register") "注册" else "登录 / 注册",
                        loading = loading,
                        height = 52.dp,
                        radius = 16.dp,
                        modifier = Modifier.fillMaxWidth().padding(top = 18.dp),
                        onClick = {
                            if (loading) return@PrimaryButton
                            error = ""
                            if (mode == "phone") {
                                val p = phone.trim(); val c = smsCode.trim()
                                if (p.length != 11 || c.length != 6) { error = "手机号 11 位、验证码 6 位都要填"; return@PrimaryButton }
                                loading = true
                                scope.launch {
                                    try { AuthStore.phoneLogin(p, c, code) }
                                    catch (e: ApiException) { error = e.message ?: "操作失败" }
                                    catch (e: Exception) { error = "操作失败，稍后再试" }
                                    loading = false
                                }
                                return@PrimaryButton
                            }
                            val name = username.trim()
                            if (name.isEmpty() || password.isEmpty()) { error = "用户名和密码都要填"; return@PrimaryButton }
                            loading = true
                            scope.launch {
                                try {
                                    if (mode == "login") {
                                        AuthStore.login(name, password)
                                    } else {
                                        val res = AuthStore.register(name, password, nick, code)
                                        pendingAuth = res
                                        val rec = res.optString("recover", "").takeIf { it.isNotBlank() && it != "null" }
                                        if (rec != null) pendingRecoverCode = rec else { res.optString("token"); AuthStore.adoptFrom(res) }
                                    }
                                } catch (e: ApiException) {
                                    error = e.message ?: "请求失败"
                                } catch (e: Exception) {
                                    error = "请求失败，稍后再试"
                                }
                                loading = false
                            }
                        }
                    )

                    PressBox(onClick = { showRecover = true }, modifier = Modifier.padding(top = 14.dp), pressedScale = 0.97f) {
                        Text("用恢复码重设密码", color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(8.dp))
                    }
                    if (mode == "register" && AuthStore.regMode != "open") {
                        Text(if (AuthStore.regMode == "review") "注册后需要管理员审核才能使用" else "需要邀请码才能注册", color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
                    }
                    val ctx = LocalContext.current
                    val pkg = remember { ctx.packageManager.getPackageInfo(ctx.packageName, 0) }
                    val versionCode = if (android.os.Build.VERSION.SDK_INT >= 28) pkg.longVersionCode else @Suppress("DEPRECATION") pkg.versionCode.toLong()
                    val uriHandler = LocalUriHandler.current
                    Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                        PressBox(onClick = { uriHandler.openUri("https://app.aiyz.cloud/terms.html") }, pressedScale = 0.96f) { Text("《用户协议》", color = skin.muted, fontSize = 12.sp) }
                        Text("和", color = skin.muted, fontSize = 12.sp)
                        PressBox(onClick = { uriHandler.openUri("https://app.aiyz.cloud/privacy.html") }, pressedScale = 0.96f) { Text("《隐私政策》", color = skin.muted, fontSize = 12.sp) }
                    }
                    Text("灼记原生 ${pkg.versionName} ($versionCode)", color = skin.muted.copy(alpha = 0.7f), fontSize = 11.sp, modifier = Modifier.padding(top = 10.dp))
                    Spacer(Modifier.height(40.dp))
                }
            }
        } else {
            RecoverScreen(onBack = { showRecover = false })
        }
    }

    if (pendingRecoverCode != null) {
        AlertDialog(
            onDismissRequest = {},
            containerColor = skin.card,
            title = { Text("请记下恢复码", color = skin.ink, fontWeight = FontWeight.Bold) },
            text = { Text("恢复码：${pendingRecoverCode}\n忘记密码时可用它重设密码，请截图或抄下来。", color = skin.muted) },
            confirmButton = {
                TextButton(onClick = {
                    val pending = pendingAuth
                    pendingRecoverCode = null; pendingAuth = null
                    if (pending != null) scope.launch { AuthStore.adoptFrom(pending) }
                }) { Text("我已记下", color = skin.accent, fontWeight = FontWeight.SemiBold) }
            }
        )
    }
}

@Composable
fun RecoverScreen(onBack: () -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var username by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var pendingAuth by remember { mutableStateOf<org.json.JSONObject?>(null) }
    var newCode by remember { mutableStateOf<String?>(null) }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "用恢复码重设密码", backLabel = "返回", onBack = onBack)
            Column(Modifier.fillMaxWidth().padding(24.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("用注册时给你的 6 位恢复码重设密码，成功后会自动登录并换一个新的恢复码。", color = skin.muted, fontSize = 13.sp, lineHeight = 20.sp)
                ZField(label = "用户名", value = username, onValueChange = { username = it }, placeholder = "你的用户名")
                ZField(label = "恢复码", value = code, onValueChange = { code = it }, placeholder = "6 位恢复码")
                ZField(label = "新密码", value = password, onValueChange = { password = it }, placeholder = "至少 6 位")
                if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
                PrimaryButton("重设密码", loading = loading, height = 50.dp, radius = 15.dp, modifier = Modifier.fillMaxWidth().padding(top = 6.dp), onClick = {
                    error = ""
                    val name = username.trim()
                    if (name.isEmpty() || code.isBlank() || password.length < 6) { error = "用户名、恢复码都要填，新密码至少 6 位"; return@PrimaryButton }
                    loading = true
                    scope.launch {
                        try {
                            val res = AuthStore.recover(name, code, password)
                            pendingAuth = res
                            newCode = res.optString("recover", "").takeIf { it.isNotBlank() && it != "null" } ?: "（服务端未返回恢复码）"
                        } catch (e: ApiException) { error = e.message ?: "操作失败" }
                        catch (e: Exception) { error = "操作失败，稍后再试" }
                        loading = false
                    }
                })
            }
        }
    }

    if (newCode != null) {
        AlertDialog(
            onDismissRequest = {},
            containerColor = skin.card,
            title = { Text("新的恢复码", color = skin.ink, fontWeight = FontWeight.Bold) },
            text = { Text("新恢复码：$newCode\n旧恢复码已失效，请重新记下这个新码。", color = skin.muted) },
            confirmButton = {
                TextButton(onClick = {
                    val pending = pendingAuth
                    newCode = null; pendingAuth = null
                    onBack()
                    pending?.let { p -> scope.launch { AuthStore.adoptFrom(p) } }
                }) { Text("我已记下", color = skin.accent, fontWeight = FontWeight.SemiBold) }
            }
        )
    }
}
