package com.bth0mp.fieldkit.pdf

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise
import com.bth0mp.fieldkit.SafePromise
import io.legere.pdfiumandroid.PdfDocument
import io.legere.pdfiumandroid.PdfiumCore
import android.graphics.Bitmap
import android.graphics.Color
import android.os.ParcelFileDescriptor
import com.facebook.react.bridge.Arguments
import java.io.File
import java.io.FileOutputStream

class PDFExtractorModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val NAME = "PDFExtractorModule"
    }

    private fun safeReject(promise: Promise, code: String, message: String, throwable: Throwable? = null) =
        SafePromise(promise, NAME).reject(code, message, throwable)

    private fun safeResolve(promise: Promise, value: Any?) =
        SafePromise(promise, NAME).resolve(value)

    override fun getName(): String = NAME

    private fun extractPageText(doc: PdfDocument, pageIndex: Int, sb: StringBuilder) {
        val page = doc.openPage(pageIndex)
        val textPage = page.openTextPage()
        val charCount = textPage.textPageCountChars()
        if (charCount > 0) {
            val text = textPage.textPageGetText(0, charCount)
            // A form feed inside the text would read as a page break and shift every later page number.
            if (text != null) sb.append(text.replace('\u000C', ' '))
        }
        textPage.close()
        page.close()
        // A form feed ends every page, empty ones too, so the JS side can count pages.
        sb.append("\u000C")
    }

    /**
     * Draw one page (numbered from 1) as a PNG `width` pixels wide, so the app can show the page a reply cited.
     * Only the newest page is kept in the cache: each render clears the ones before it.
     */
    @ReactMethod
    fun renderPage(filePath: String, page: Double, width: Double, promise: Promise) {
        Thread {
            try {
                val file = File(filePath)
                if (!file.exists()) {
                    safeReject(promise, "PDF_ERROR", "File not found: $filePath")
                    return@Thread
                }
                val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
                val doc = PdfiumCore(reactApplicationContext).newDocument(fd)
                try {
                    val index = page.toInt() - 1
                    if (index < 0 || index >= doc.getPageCount()) {
                        safeReject(promise, "PDF_PAGE", "There is no page ${page.toInt()}")
                        return@Thread
                    }
                    val pdfPage = doc.openPage(index)
                    try {
                        val w = width.toInt().coerceIn(200, 2000)
                        val h = (w.toLong() * pdfPage.getPageHeightPoint() / maxOf(1, pdfPage.getPageWidthPoint()))
                            .toInt().coerceIn(1, 4000)
                        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                        bitmap.eraseColor(Color.WHITE)
                        pdfPage.renderPageBitmap(bitmap, 0, 0, w, h)
                        val dir = File(reactApplicationContext.cacheDir, "pdf-pages")
                        dir.deleteRecursively()
                        dir.mkdirs()
                        // A new name each time, so the image view does not show a cached older page.
                        val out = File(dir, "page-${System.currentTimeMillis()}.png")
                        FileOutputStream(out).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
                        bitmap.recycle()
                        val result = Arguments.createMap()
                        result.putString("uri", "file://${out.absolutePath}")
                        result.putInt("width", w)
                        result.putInt("height", h)
                        safeResolve(promise, result)
                    } finally {
                        pdfPage.close()
                    }
                } finally {
                    doc.close()
                    fd.close()
                }
            } catch (e: Exception) {
                safeReject(promise, "PDF_ERROR", "Failed to draw the page: ${e.message}", e)
            }
        }.start()
    }

    @ReactMethod
    fun extractText(filePath: String, maxChars: Double, promise: Promise) {
        Thread {
            try {
                val file = File(filePath)
                if (!file.exists()) {
                    safeReject(promise, "PDF_ERROR", "File not found: $filePath")
                    return@Thread
                }

                val limit = maxChars.toInt()
                val core = PdfiumCore(reactApplicationContext)
                val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
                val doc = core.newDocument(fd)
                val pageCount = doc.getPageCount()
                val sb = StringBuilder()

                for (i in 0 until pageCount) {
                    extractPageText(doc, i, sb)

                    if (sb.length >= limit) {
                        sb.setLength(limit)
                        sb.append("\n\n... [Extracted ${i + 1} of $pageCount pages]")
                        break
                    }
                }

                doc.close()
                fd.close()
                safeResolve(promise, sb.toString())
            } catch (e: Exception) {
                safeReject(promise, "PDF_ERROR", "Failed to extract text: ${e.message}", e)
            }
        }.start()
    }
}
