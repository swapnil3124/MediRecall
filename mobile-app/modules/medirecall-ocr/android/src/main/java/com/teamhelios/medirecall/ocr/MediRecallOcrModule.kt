package com.teamhelios.medirecall.ocr

import android.net.Uri
import android.os.SystemClock
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class MediRecallOcrModule : Module() {
  private val latinClient by lazy {
    TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
  }

  private val devanagariClient by lazy {
    TextRecognition.getClient(DevanagariTextRecognizerOptions.Builder().build())
  }

  override fun definition() = ModuleDefinition {
    Name("MediRecallOcr")

    AsyncFunction("recognizeImageAsync") { uriString: String, script: String?, promise: Promise ->
      val startNs = SystemClock.elapsedRealtimeNanos()
      try {
        val context = appContext.reactContext ?: run {
          promise.reject("ERR_CONTEXT", "React context is unavailable", null)
          return@AsyncFunction
        }

        if (uriString.isBlank()) {
          promise.reject("ERR_INVALID_URI", "Image URI is empty", null)
          return@AsyncFunction
        }

        val uri = if (uriString.startsWith("/")) {
          Uri.fromFile(File(uriString))
        } else {
          Uri.parse(uriString)
        }

        val inputImage = InputImage.fromFilePath(context, uri)
        val client = if (script == "devanagari") devanagariClient else latinClient

        client.process(inputImage)
          .addOnSuccessListener { result ->
            val elapsedMs = (SystemClock.elapsedRealtimeNanos() - startNs) / 1_000_000.0
            promise.resolve(serializeResult(result, elapsedMs, script ?: "latin"))
          }
          .addOnFailureListener { e ->
            promise.reject("ERR_OCR_FAILED", e.message ?: "ML Kit text recognition failed", e)
          }
      } catch (e: Exception) {
        promise.reject("ERR_OCR_IMAGE", e.message ?: "Failed to load image for OCR", e)
      }
    }

    Function("isBundledModelAvailable") {
      true
    }
  }

  private fun serializeResult(result: Text, elapsedMs: Double, script: String): Map<String, Any?> {
    val blocks = result.textBlocks.map { block ->
      val lines = block.lines.map { line ->
        val elements = line.elements.map { element ->
          val conf = element.confidence.takeIf { !it.isNaN() && it >= 0f && it <= 1f }?.toDouble()
          mapOf(
            "text" to element.text,
            "confidence" to conf,
            "angle" to element.angle.toDouble(),
            "frame" to rectToMap(element.boundingBox)
          )
        }
        val lineConf = line.confidence.takeIf { !it.isNaN() && it >= 0f && it <= 1f }?.toDouble()
        mapOf(
          "text" to line.text,
          "confidence" to lineConf,
          "angle" to line.angle.toDouble(),
          "frame" to rectToMap(line.boundingBox),
          "elements" to elements
        )
      }
      mapOf(
        "text" to block.text,
        "frame" to rectToMap(block.boundingBox),
        "lines" to lines
      )
    }

    return mapOf(
      "text" to result.text,
      "blocks" to blocks,
      "processingTimeMs" to elapsedMs,
      "script" to script,
      "engine" to "mlkit-text-recognition-v2-bundled"
    )
  }

  private fun rectToMap(rect: android.graphics.Rect?): Map<String, Int>? {
    if (rect == null) return null
    return mapOf(
      "x" to rect.left,
      "y" to rect.top,
      "width" to rect.width(),
      "height" to rect.height()
    )
  }
}
