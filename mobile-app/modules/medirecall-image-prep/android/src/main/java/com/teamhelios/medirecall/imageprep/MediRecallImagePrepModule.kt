package com.teamhelios.medirecall.imageprep

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.SystemClock
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.opencv.android.OpenCVLoader
import org.opencv.android.Utils
import org.opencv.core.Core
import org.opencv.core.CvType
import org.opencv.core.Mat
import org.opencv.core.MatOfDouble
import org.opencv.core.Rect
import org.opencv.core.Size
import org.opencv.imgproc.Imgproc
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import kotlin.math.max
import kotlin.math.min

class MediRecallImagePrepModule : Module() {
  @Volatile
  private var openCvInitialized = false

  private fun ensureOpenCv(): Boolean {
    if (!openCvInitialized) {
      synchronized(this) {
        if (!openCvInitialized) {
          openCvInitialized = OpenCVLoader.initLocal()
        }
      }
    }
    return openCvInitialized
  }

  override fun definition() = ModuleDefinition {
    Name("MediRecallImagePrep")

    Function("isOpenCvAvailable") {
      ensureOpenCv()
    }

    AsyncFunction("analyzeAndPreprocessAsync") { uriString: String, options: Map<String, Any?>?, promise: Promise ->
      val startNs = SystemClock.elapsedRealtimeNanos()
      try {
        val context = appContext.reactContext ?: run {
          promise.reject("ERR_CONTEXT", "React context unavailable", null)
          return@AsyncFunction
        }

        if (!ensureOpenCv()) {
          promise.reject("ERR_OPENCV_INIT", "Failed to initialize OpenCV native library", null)
          return@AsyncFunction
        }

        val bitmap = decodeBitmapFromUri(context, uriString) ?: run {
          promise.reject("ERR_IMAGE_DECODE", "Could not decode image URI: $uriString", null)
          return@AsyncFunction
        }

        val rgba = Mat()
        Utils.bitmapToMat(bitmap, rgba)

        // Optional crop and rotation
        var working = rgba
        val rotationDeg = (options?.get("rotationDegrees") as? Number)?.toInt() ?: 0
        if (rotationDeg != 0) {
          val rotated = Mat()
          when (((rotationDeg % 360) + 360) % 360) {
            90 -> Core.rotate(working, rotated, Core.ROTATE_90_CLOCKWISE)
            180 -> Core.rotate(working, rotated, Core.ROTATE_180)
            270 -> Core.rotate(working, rotated, Core.ROTATE_90_COUNTERCLOCKWISE)
            else -> working.copyTo(rotated)
          }
          if (working !== rgba) working.release()
          working = rotated
        }

        @Suppress("UNCHECKED_CAST")
        val cropMap = options?.get("cropRect") as? Map<String, Any?>
        if (cropMap != null) {
          val isNormalized = (cropMap["normalized"] as? Boolean) == true
          val rawX = (cropMap["x"] as? Number)?.toDouble() ?: 0.0
          val rawY = (cropMap["y"] as? Number)?.toDouble() ?: 0.0
          val rawW = (cropMap["width"] as? Number)?.toDouble() ?: (if (isNormalized) 1.0 else working.cols().toDouble())
          val rawH = (cropMap["height"] as? Number)?.toDouble() ?: (if (isNormalized) 1.0 else working.rows().toDouble())

          val cx = (if (isNormalized) rawX * working.cols() else rawX).toInt().coerceIn(0, max(0, working.cols() - 2))
          val cy = (if (isNormalized) rawY * working.rows() else rawY).toInt().coerceIn(0, max(0, working.rows() - 2))
          val cw = (if (isNormalized) rawW * working.cols() else rawW).toInt()
            .coerceIn(1, working.cols() - cx)
          val ch = (if (isNormalized) rawH * working.rows() else rawH).toInt()
            .coerceIn(1, working.rows() - cy)

          val cropped = Mat(working, Rect(cx, cy, cw, ch)).clone()
          if (working !== rgba) working.release()
          working = cropped
        }

        // Cap oversized full-frame photos to 2048px max dimension to stay fast & memory-safe
        val maxDim = max(working.cols(), working.rows())
        if (maxDim > 2048) {
          val scale = 2048.0 / maxDim.toDouble()
          val resized = Mat()
          Imgproc.resize(working, resized, Size(), scale, scale, Imgproc.INTER_AREA)
          if (working !== rgba) working.release()
          working = resized
        }

        // Convert to grayscale
        val gray = Mat()
        Imgproc.cvtColor(working, gray, Imgproc.COLOR_RGBA2GRAY)

        // Quality metrics on working image
        val quality = computeQualityMetrics(working, gray)
        @Suppress("UNCHECKED_CAST")
        val warningsList = (quality["warnings"] as? List<String>) ?: emptyList()
        val hasGlareOrLowContrast = warningsList.any {
          it == "SEVERE_GLARE" || it == "MODERATE_GLARE" || it == "LOW_CONTRAST" || it == "LOW_LIGHTING"
        }

        // Save working original (if cropped/rotated) or retain original reference
        val sessionDir = File(context.cacheDir, "medirecall_prep").apply { mkdirs() }
        val prefix = UUID.randomUUID().toString().take(8)
        val workingOriginalUri = saveMatToJpeg(working, File(sessionDir, "${prefix}_orig.jpg"))

        // Variant 1: Grayscale + illumination normalization (when uneven/glare) + CLAHE + unsharp
        val claheMat = enhanceClaheAndSharpen(gray, flattenIllumination = hasGlareOrLowContrast)
        val claheUri = saveMatToJpeg(claheMat, File(sessionDir, "${prefix}_clahe.jpg"))

        // Variant 2: Dot-matrix recovery (upscale small text + CLAHE + morphological close + sharpen)
        val dotMatrixMat = enhanceDotMatrix(gray)
        val dotMatrixUri = saveMatToJpeg(dotMatrixMat, File(sessionDir, "${prefix}_dotmatrix.jpg"))

        // Variant 3: Adaptive threshold for low-contrast / uneven foil illumination
        val adaptiveMat = applyAdaptiveThreshold(gray)
        val adaptiveUri = saveMatToJpeg(adaptiveMat, File(sessionDir, "${prefix}_adaptive.jpg"))

        // Release native Mats
        claheMat.release()
        dotMatrixMat.release()
        adaptiveMat.release()
        gray.release()
        if (working !== rgba) working.release()
        rgba.release()
        bitmap.recycle()

        val elapsedMs = (SystemClock.elapsedRealtimeNanos() - startNs) / 1_000_000.0

        promise.resolve(
          mapOf(
            "originalUri" to uriString,
            "workingOriginalUri" to workingOriginalUri,
            "variants" to mapOf(
              "claheUri" to claheUri,
              "dotMatrixUri" to dotMatrixUri,
              "adaptiveThresholdUri" to adaptiveUri
            ),
            "quality" to quality,
            "processingTimeMs" to elapsedMs
          )
        )
      } catch (e: Exception) {
        promise.reject("ERR_IMAGE_PREP", e.message ?: "Image preprocessing failed", e)
      }
    }

    AsyncFunction("cleanupSessionFilesAsync") { uris: List<String>, promise: Promise ->
      try {
        var deleted = 0
        for (u in uris) {
          val path = if (u.startsWith("file://")) Uri.parse(u).path else u
          if (!path.isNullOrBlank()) {
            val f = File(path)
            if (f.exists() && f.absolutePath.contains("medirecall_prep")) {
              if (f.delete()) deleted++
            }
          }
        }
        promise.resolve(deleted)
      } catch (e: Exception) {
        promise.reject("ERR_CLEANUP", e.message, e)
      }
    }
  }

  private fun decodeBitmapFromUri(context: android.content.Context, uriString: String): Bitmap? {
    val opts = BitmapFactory.Options().apply {
      inPreferredConfig = Bitmap.Config.ARGB_8888
    }
    return if (uriString.startsWith("/")) {
      BitmapFactory.decodeFile(uriString, opts)
    } else {
      val uri = Uri.parse(uriString)
      context.contentResolver.openInputStream(uri)?.use { stream ->
        BitmapFactory.decodeStream(stream, null, opts)
      }
    }
  }

  private fun computeQualityMetrics(rgba: Mat, gray: Mat): Map<String, Any> {
    // 1. Laplacian variance for blur detection
    val lap = Mat()
    Imgproc.Laplacian(gray, lap, CvType.CV_64F)
    val lapMean = MatOfDouble()
    val lapStd = MatOfDouble()
    Core.meanStdDev(lap, lapMean, lapStd)
    val lapStdVal = lapStd.get(0, 0)[0]
    val laplacianVariance = lapStdVal * lapStdVal
    lap.release()
    lapMean.release()
    lapStd.release()

    // 2. Mean brightness & contrast std dev
    val grayMean = MatOfDouble()
    val grayStd = MatOfDouble()
    Core.meanStdDev(gray, grayMean, grayStd)
    val meanBrightness = grayMean.get(0, 0)[0]
    val contrastStdDev = grayStd.get(0, 0)[0]
    grayMean.release()
    grayStd.release()

    // 3. Glare ratio (pixels near saturation > 245 in grayscale)
    val glareMask = Mat()
    Imgproc.threshold(gray, glareMask, 245.0, 255.0, Imgproc.THRESH_BINARY)
    val glarePixels = Core.countNonZero(glareMask)
    val totalPixels = max(1, gray.rows() * gray.cols())
    val glareRatio = glarePixels.toDouble() / totalPixels.toDouble()
    glareMask.release()

    val warnings = mutableListOf<String>()
    if (laplacianVariance < 45.0) warnings.add("BLURRY_IMAGE")
    if (glareRatio > 0.14) warnings.add("SEVERE_GLARE")
    else if (glareRatio > 0.06) warnings.add("MODERATE_GLARE")
    if (meanBrightness < 55.0) warnings.add("LOW_LIGHTING")
    if (contrastStdDev < 22.0) warnings.add("LOW_CONTRAST")
    if (min(rgba.cols(), rgba.rows()) < 360) warnings.add("LOW_RESOLUTION")

    val qualityStatus = when {
      laplacianVariance < 20.0 || glareRatio > 0.25 -> "POOR"
      warnings.isNotEmpty() -> "FAIR"
      else -> "GOOD"
    }

    return mapOf(
      "laplacianVariance" to laplacianVariance,
      "glareRatio" to glareRatio,
      "meanBrightness" to meanBrightness,
      "contrastStdDev" to contrastStdDev,
      "width" to rgba.cols(),
      "height" to rgba.rows(),
      "warnings" to warnings,
      "qualityStatus" to qualityStatus
    )
  }

  private fun enhanceClaheAndSharpen(gray: Mat, flattenIllumination: Boolean = false): Mat {
    val denoised = Mat()
    Imgproc.bilateralFilter(gray, denoised, 5, 45.0, 45.0)

    val base = if (flattenIllumination) {
      // Gently flatten uneven foil lighting / specular glare halos before CLAHE
      val bg = Mat()
      val kSize = max(31, (min(gray.cols(), gray.rows()) / 12) or 1)
      Imgproc.GaussianBlur(denoised, bg, Size(kSize.toDouble(), kSize.toDouble()), 0.0)
      val norm = Mat()
      Core.divide(denoised, bg, norm, 180.0, CvType.CV_8UC1)
      bg.release()
      denoised.release()
      norm
    } else {
      denoised
    }

    val clahe = Imgproc.createCLAHE(2.5, Size(8.0, 8.0))
    val enhanced = Mat()
    clahe.apply(base, enhanced)

    // Mild unsharp mask
    val blurred = Mat()
    Imgproc.GaussianBlur(enhanced, blurred, Size(0.0, 0.0), 1.2)
    val sharpened = Mat()
    Core.addWeighted(enhanced, 1.35, blurred, -0.35, 0.0, sharpened)

    base.release()
    enhanced.release()
    blurred.release()
    return sharpened
  }

  private fun enhanceDotMatrix(gray: Mat): Mat {
    // Upscale small text for dot-matrix ink separation
    val working = Mat()
    if (gray.cols() < 1200) {
      val scale = min(2.0, 1200.0 / max(1, gray.cols()))
      Imgproc.resize(gray, working, Size(), scale, scale, Imgproc.INTER_CUBIC)
    } else {
      gray.copyTo(working)
    }

    val clahe = Imgproc.createCLAHE(3.0, Size(8.0, 8.0))
    val enhanced = Mat()
    clahe.apply(working, enhanced)

    // Invert -> dilate/close dark dot-matrix characters -> restore
    val inverted = Mat()
    Core.bitwise_not(enhanced, inverted)
    val kernel = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, Size(3.0, 3.0))
    val closed = Mat()
    Imgproc.morphologyEx(inverted, closed, Imgproc.MORPH_CLOSE, kernel)
    val restored = Mat()
    Core.bitwise_not(closed, restored)

    val blurred = Mat()
    Imgproc.GaussianBlur(restored, blurred, Size(0.0, 0.0), 1.0)
    val sharpened = Mat()
    Core.addWeighted(restored, 1.25, blurred, -0.25, 0.0, sharpened)

    working.release()
    enhanced.release()
    inverted.release()
    kernel.release()
    closed.release()
    restored.release()
    blurred.release()
    return sharpened
  }

  private fun applyAdaptiveThreshold(gray: Mat): Mat {
    val blurred = Mat()
    Imgproc.GaussianBlur(gray, blurred, Size(3.0, 3.0), 0.0)
    val clahe = Imgproc.createCLAHE(2.0, Size(8.0, 8.0))
    val enhanced = Mat()
    clahe.apply(blurred, enhanced)

    val thresh = Mat()
    Imgproc.adaptiveThreshold(
      enhanced,
      thresh,
      255.0,
      Imgproc.ADAPTIVE_THRESH_GAUSSIAN_C,
      Imgproc.THRESH_BINARY,
      25,
      10.0
    )

    blurred.release()
    enhanced.release()
    return thresh
  }

  private fun saveMatToJpeg(mat: Mat, file: File): String {
    val rgba = Mat()
    if (mat.channels() == 1) {
      Imgproc.cvtColor(mat, rgba, Imgproc.COLOR_GRAY2RGBA)
    } else if (mat.channels() == 3) {
      Imgproc.cvtColor(mat, rgba, Imgproc.COLOR_BGR2RGBA)
    } else {
      mat.copyTo(rgba)
    }
    val bmp = Bitmap.createBitmap(rgba.cols(), rgba.rows(), Bitmap.Config.ARGB_8888)
    Utils.matToBitmap(rgba, bmp)
    FileOutputStream(file).use { out ->
      bmp.compress(Bitmap.CompressFormat.JPEG, 92, out)
    }
    bmp.recycle()
    rgba.release()
    return Uri.fromFile(file).toString()
  }
}
