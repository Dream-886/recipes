package cloud.aiyz.zhuoji.nativeapp.ui

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID

fun decodeBitmapFromUri(ctx: android.content.Context, uri: Uri, maxSide: Int = 1600): Bitmap? {
    return try {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
        var sample = 1
        val big = maxOf(opts.outWidth, opts.outHeight)
        while (big / sample > maxSide * 2) sample *= 2
        val opts2 = BitmapFactory.Options().apply { inSampleSize = sample }
        val bmp = ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts2) } ?: return null
        val scale = minOf(1f, maxSide.toFloat() / maxOf(bmp.width, bmp.height))
        if (scale < 1f) Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt().coerceAtLeast(1), (bmp.height * scale).toInt().coerceAtLeast(1), true) else bmp
    } catch (e: Exception) { null }
}

@Composable
fun rememberGalleryPicker(multi: Boolean = true, maxCount: Int = 9, onImages: (List<Bitmap>) -> Unit): () -> Unit {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val currentOnImages by rememberUpdatedState(onImages)
    val singleLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) scope.launch {
            val bmp = withContext(Dispatchers.IO) { decodeBitmapFromUri(ctx, uri) }
            if (bmp != null) currentOnImages(listOf(bmp)) else toast("照片读取失败，换一张试试")
        }
    }
    val multiLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        if (uris.isNotEmpty()) scope.launch {
            val list = withContext(Dispatchers.IO) { uris.take(maxCount).mapNotNull { decodeBitmapFromUri(ctx, it) } }
            if (list.isNotEmpty()) currentOnImages(list) else toast("照片读取失败，换一张试试")
        }
    }
    return remember(multi) { { if (multi) multiLauncher.launch("image/*") else singleLauncher.launch("image/*") } }
}

@Composable
fun rememberCameraPicker(onImage: (Bitmap) -> Unit): () -> Unit {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var pendingFile by remember { mutableStateOf<File?>(null) }
    val currentOnImage by rememberUpdatedState(onImage)
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val f = pendingFile
        pendingFile = null
        if (ok && f != null && f.exists()) {
            scope.launch {
                val bmp = withContext(Dispatchers.IO) {
                    try {
                        val opts = BitmapFactory.Options().apply { inSampleSize = 2 }
                        val raw = BitmapFactory.decodeFile(f.absolutePath, opts)
                        if (raw == null) null else {
                            val scale = minOf(1f, 1600f / maxOf(raw.width, raw.height))
                            if (scale < 1f) Bitmap.createScaledBitmap(raw, (raw.width * scale).toInt(), (raw.height * scale).toInt(), true) else raw
                        }
                    } catch (e: Exception) { null }
                }
                if (bmp != null) currentOnImage(bmp) else toast("照片读取失败，换一张试试")
            }
        }
    }
    return remember {
        {
            try {
                val dir = File(ctx.cacheDir, "camera").apply { mkdirs() }
                val file = File(dir, "cam_${UUID.randomUUID()}.jpg")
                pendingFile = file
                val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
                launcher.launch(uri)
            } catch (e: Exception) { toast("相机打不开，换相册试试") }
        }
    }
}
