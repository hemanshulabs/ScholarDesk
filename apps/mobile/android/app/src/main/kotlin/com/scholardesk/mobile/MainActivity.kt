package com.scholardesk.mobile

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.ByteArrayOutputStream
import java.io.File

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val messenger = flutterEngine.dartExecutor.binaryMessenger
        MethodChannel(messenger, "scholardesk/pdf", io.flutter.plugin.common.StandardMethodCodec.INSTANCE,
            messenger.makeBackgroundTaskQueue()).setMethodCallHandler { call, result ->
            if (call.method != "render") {
                result.notImplemented()
                return@setMethodCallHandler
            }
            try {
                val bytes = requireNotNull(call.argument<ByteArray>("bytes"))
                require(bytes.size in 1..262144)
                result.success(renderPage(bytes, requireNotNull(call.argument<Int>("index"))))
            } catch (_: Exception) {
                result.error("pdf", "Unable to render this page.", null)
            }
        }
    }

    private fun renderPage(bytes: ByteArray, index: Int): Map<String, Any> {
        // PdfRenderer needs a seekable descriptor. Unlink the private file as soon as it is open.
        val file = File.createTempFile("preview", ".pdf", cacheDir)
        val descriptor = try {
            file.writeBytes(bytes)
            ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
        } finally {
            file.delete()
        }
        val renderer = try {
            PdfRenderer(descriptor)
        } catch (error: Exception) {
            descriptor.close()
            throw error
        }
        renderer.use {
            it.openPage(index).use { page ->
                val scale = 2048.0 / maxOf(page.width, page.height)
                val bitmap = Bitmap.createBitmap((page.width * scale).toInt().coerceAtLeast(1),
                    (page.height * scale).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
                try {
                    bitmap.eraseColor(Color.WHITE)
                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    val output = ByteArrayOutputStream()
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 92, output)
                    return mapOf("image" to output.toByteArray(), "count" to renderer.pageCount)
                } finally {
                    bitmap.recycle()
                }
            }
        }
    }
}
