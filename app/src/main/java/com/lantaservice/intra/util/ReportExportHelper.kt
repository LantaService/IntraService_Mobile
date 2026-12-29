package com.lantaservice.intra.util

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.widget.Toast
import androidx.core.content.FileProvider
import com.lantaservice.intra.BuildConfig
import com.lantaservice.intra.data.model.ManagerPortalHelper
import com.lantaservice.intra.data.model.ManagerRoutesExportEngineer
import com.lantaservice.intra.data.model.ManagerRoutesExportPoint
import com.lantaservice.intra.data.model.ManagerRoutesExportResponse
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.tan

enum class ShareTarget {
    TELEGRAM,
    MAX,
    SYSTEM
}

object ReportExportHelper {

    private val TELEGRAM_PACKAGES = listOf(
        "org.telegram.messenger",
        "org.telegram.messenger.web",
        "org.thunderdog.challegram"
    )
    private const val MAX_PACKAGE = "ru.oneme.app"
    private const val OSM_BATCH_TIMEOUT_MS = 3000L
    private const val OSM_TILE_CONNECT_TIMEOUT_MS = 1500
    private const val OSM_TILE_READ_TIMEOUT_MS = 1500
    private const val MAX_OSM_TILES = 28

    internal data class OsmTileKey(val tx: Int, val ty: Int, val wrappedX: Int)

    private val ROUTE_PALETTE = intArrayOf(
        0xFF0284C7.toInt(),
        0xFF059669.toInt(),
        0xFFEA580C.toInt(),
        0xFF7C3AED.toInt(),
        0xFFDC2626.toInt(),
        0xFF0891B2.toInt(),
        0xFFB45309.toInt(),
        0xFF4F46E5.toInt(),
        0xFF0D9488.toInt(),
        0xFFBE185D.toInt()
    )

    suspend fun renderRoutesMapPng(
        context: Context,
        data: ManagerRoutesExportResponse,
        fileName: String
    ): File = withContext(Dispatchers.IO) {
        val engineers = data.engineers.filterNot {
            ManagerPortalHelper.isExcludedEngineerIdentity(it.login, it.fio)
        }
        val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "routes_map.png" }
        val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
        val outFile = File(exportDir, safeName)

        val width = 1440
        val headerH = 128
        val mapH = 720
        val tableTopPad = 28
        val tableHeaderH = 44
        val rowH = 38
        val tableBottomPad = 22
        val footerH = 48
        val dataRowCount = max(1, engineers.size)
        val tableH = tableTopPad + tableHeaderH + (dataRowCount + 1) * rowH + tableBottomPad
        val totalH = headerH + mapH + tableH + footerH

        val bitmap = Bitmap.createBitmap(width, totalH, Bitmap.Config.ARGB_8888)
        try {
            val canvas = Canvas(bitmap)
            canvas.drawColor(Color.WHITE)

            drawHeaderBanner(canvas, width, headerH, data, engineers)
            drawMapSection(canvas, width, headerH, mapH, engineers)
            drawStatsTable(canvas, width, headerH + mapH + tableTopPad, tableHeaderH, rowH, engineers)
            drawFooter(canvas, width, totalH - footerH, footerH)

            FileOutputStream(outFile).use { fos ->
                bitmap.compress(Bitmap.CompressFormat.PNG, 100, fos)
                fos.flush()
            }
        } finally {
            bitmap.recycle()
        }
        outFile
    }

    private fun drawHeaderBanner(
        canvas: Canvas,
        width: Int,
        headerH: Int,
        data: ManagerRoutesExportResponse,
        engineers: List<ManagerRoutesExportEngineer>
    ) {
        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                0f,
                0f,
                width.toFloat(),
                headerH.toFloat(),
                Color.parseColor("#0B4F9A"),
                Color.parseColor("#1976D2"),
                Shader.TileMode.CLAMP
            )
        }
        canvas.drawRect(0f, 0f, width.toFloat(), headerH.toFloat(), bgPaint)

        val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = 34f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#E0F2FE")
            textSize = 21f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
        }

        val totalTickets = engineers.sumOf { it.totalCount }
        val totalCompleted = engineers.sumOf { it.completedCount }
        val totalKm = engineers.sumOf { it.distanceKm }
        val periodText = data.periodLabel.ifBlank { "Выбранный период" }

        canvas.drawText("Карта маршрутов и статистика инженеров", 32f, 54f, titlePaint)
        canvas.drawText(
            "Период: $periodText  |  Инженеров: ${engineers.size}  |  Заявок: $totalTickets (выполнено: $totalCompleted)  |  Пробег: ${"%.1f".format(Locale.US, totalKm)} км",
            32f,
            96f,
            subPaint
        )
    }

    private suspend fun drawMapSection(
        canvas: Canvas,
        width: Int,
        topY: Int,
        mapH: Int,
        engineers: List<ManagerRoutesExportEngineer>
    ) {
        val mapRect = Rect(0, topY, width, topY + mapH)
        canvas.save()
        canvas.clipRect(mapRect)

        val mapBgPaint = Paint().apply { color = Color.parseColor("#EAF1F8") }
        canvas.drawRect(mapRect, mapBgPaint)

        val allPoints = engineers.flatMap { it.points }.filter { isValidGeo(it) }
        val minLat: Double
        val maxLat: Double
        val minLon: Double
        val maxLon: Double
        if (allPoints.isEmpty()) {
            minLat = 55.70
            maxLat = 55.82
            minLon = 37.52
            maxLon = 37.72
        } else {
            val rawMinLat = allPoints.minOf { it.lat }
            val rawMaxLat = allPoints.maxOf { it.lat }
            val rawMinLon = allPoints.minOf { it.lon }
            val rawMaxLon = allPoints.maxOf { it.lon }
            val latPad = max(0.008, (rawMaxLat - rawMinLat) * 0.16)
            val lonPad = max(0.012, (rawMaxLon - rawMinLon) * 0.16)
            minLat = rawMinLat - latPad
            maxLat = rawMaxLat + latPad
            minLon = rawMinLon - lonPad
            maxLon = rawMaxLon + lonPad
        }

        val zoom = chooseBestZoom(minLat, maxLat, minLon, maxLon, width - 96, mapH - 96)
        val centerLat = (minLat + maxLat) / 2.0
        val centerLon = (minLon + maxLon) / 2.0
        val centerWorldX = lonToTileX(centerLon, zoom) * 256.0
        val centerWorldY = latToTileY(centerLat, zoom) * 256.0
        val mapCenterPxX = width / 2.0
        val mapCenterPxY = topY + mapH / 2.0

        fun projectX(lon: Double): Float =
            (mapCenterPxX + (lonToTileX(lon, zoom) * 256.0 - centerWorldX)).toFloat()

        fun projectY(lat: Double): Float =
            (mapCenterPxY + (latToTileY(lat, zoom) * 256.0 - centerWorldY)).toFloat()

        // Draw subtle coordinate grid first (clean fallback if offline or partial tiles)
        drawFallbackGrid(canvas, width, topY, mapH, minLat, maxLat, minLon, maxLon)

        // Download exact OSM tile grid covering the full 1440x720 viewport in parallel with 3s hard timeout
        val tileKeys = computeOsmTileKeys(
            centerWorldX = centerWorldX,
            centerWorldY = centerWorldY,
            viewportW = width,
            viewportH = mapH,
            zoom = zoom
        )
        val tilePaint = Paint(Paint.FILTER_BITMAP_FLAG)
        val loadedTiles = fetchOsmTilesParallel(zoom, tileKeys)
        try {
            tileKeys.forEach { key ->
                val tileBmp = loadedTiles[key.wrappedX to key.ty] ?: return@forEach
                val left = (mapCenterPxX + (key.tx * 256.0 - centerWorldX)).toFloat()
                val top = (mapCenterPxY + (key.ty * 256.0 - centerWorldY)).toFloat()
                canvas.drawBitmap(tileBmp, left, top, tilePaint)
            }
        } finally {
            loadedTiles.values.forEach { bmp ->
                if (!bmp.isRecycled) bmp.recycle()
            }
        }

        // Subtle border around map frame
        val framePaint = Paint().apply {
            color = Color.parseColor("#CBD5E1")
            style = Paint.Style.STROKE
            strokeWidth = 2f
        }
        canvas.drawRect(0f, topY.toFloat(), width.toFloat(), (topY + mapH).toFloat(), framePaint)

        // Draw engineer route polylines, directional dots, and A/B pins
        engineers.forEachIndexed { idx, eng ->
            val pts = eng.points.filter { isValidGeo(it) }
            if (pts.isEmpty()) return@forEachIndexed
            val routeColor = resolveEngineerColor(eng, idx)

            if (pts.size >= 2) {
                val path = Path()
                pts.forEachIndexed { pIdx, pt ->
                    val px = projectX(pt.lon)
                    val py = projectY(pt.lat)
                    if (pIdx == 0) path.moveTo(px, py) else path.lineTo(px, py)
                }
                val outlinePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = Color.WHITE
                    style = Paint.Style.STROKE
                    strokeWidth = 10f
                    strokeCap = Paint.Cap.ROUND
                    strokeJoin = Paint.Join.ROUND
                }
                val linePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = routeColor
                    style = Paint.Style.STROKE
                    strokeWidth = 6f
                    strokeCap = Paint.Cap.ROUND
                    strokeJoin = Paint.Join.ROUND
                }
                canvas.drawPath(path, outlinePaint)
                canvas.drawPath(path, linePaint)
            }

            // Waypoint dots
            val dotFill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.WHITE
                style = Paint.Style.FILL
            }
            val dotStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = routeColor
                style = Paint.Style.STROKE
                strokeWidth = 3f
            }
            pts.forEach { pt ->
                val px = projectX(pt.lon)
                val py = projectY(pt.lat)
                canvas.drawCircle(px, py, 5f, dotFill)
                canvas.drawCircle(px, py, 5f, dotStroke)
            }

            // Start pin (A) and Finish pin (B)
            val startPt = pts.first()
            val endPt = pts.last()
            drawMapPin(canvas, projectX(startPt.lon), projectY(startPt.lat), "A", routeColor)
            if (pts.size > 1) {
                drawMapPin(canvas, projectX(endPt.lon), projectY(endPt.lat), "B", routeColor)
            }
            val label = ManagerPortalHelper.shortSurnameLabel(eng.fio, eng.login)
            drawEngineerPinLabel(canvas, projectX(endPt.lon), projectY(endPt.lat) - 22f, label, routeColor)
        }

        if (allPoints.isEmpty()) {
            val emptyBoxPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.argb(230, 255, 255, 255)
                style = Paint.Style.FILL
            }
            val emptyBorder = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.parseColor("#94A3B8")
                style = Paint.Style.STROKE
                strokeWidth = 2f
            }
            val box = RectF(width / 2f - 260f, topY + mapH / 2f - 34f, width / 2f + 260f, topY + mapH / 2f + 34f)
            canvas.drawRoundRect(box, 8f, 8f, emptyBoxPaint)
            canvas.drawRoundRect(box, 8f, 8f, emptyBorder)
            val msgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.parseColor("#0F172A")
                textSize = 22f
                textAlign = Paint.Align.CENTER
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            }
            canvas.drawText("GPS-точки маршрутов за период отсутствуют", width / 2f, topY + mapH / 2f + 8f, msgPaint)
        }

        canvas.restore()
    }

    private fun drawFallbackGrid(
        canvas: Canvas,
        width: Int,
        topY: Int,
        mapH: Int,
        minLat: Double,
        maxLat: Double,
        minLon: Double,
        maxLon: Double
    ) {
        val gridPaint = Paint().apply {
            color = Color.parseColor("#D5E2EE")
            strokeWidth = 1.5f
        }
        val coordPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#64748B")
            textSize = 14f
        }
        val cols = 6
        val rows = 4
        for (c in 1 until cols) {
            val x = width * c / cols.toFloat()
            canvas.drawLine(x, topY.toFloat(), x, (topY + mapH).toFloat(), gridPaint)
            val lonVal = minLon + (maxLon - minLon) * (c / cols.toDouble())
            canvas.drawText("%.3f".format(Locale.US, lonVal), x + 6f, (topY + 20).toFloat(), coordPaint)
        }
        for (r in 1 until rows) {
            val y = topY + mapH * r / rows.toFloat()
            canvas.drawLine(0f, y, width.toFloat(), y, gridPaint)
            val latVal = maxLat - (maxLat - minLat) * (r / rows.toDouble())
            canvas.drawText("%.3f".format(Locale.US, latVal), 10f, y - 6f, coordPaint)
        }
    }

    private fun drawMapPin(canvas: Canvas, x: Float, y: Float, letter: String, color: Int) {
        val whiteRing = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            this.color = Color.WHITE
            style = Paint.Style.FILL
        }
        val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            this.color = color
            style = Paint.Style.FILL
        }
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            this.color = Color.WHITE
            textSize = 15f
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        canvas.drawCircle(x, y, 16f, whiteRing)
        canvas.drawCircle(x, y, 13f, fill)
        canvas.drawText(letter, x, y + 5.5f, textPaint)
    }

    private fun drawEngineerPinLabel(canvas: Canvas, x: Float, bottomY: Float, label: String, color: Int) {
        val txtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            this.color = Color.BLACK
            textSize = 16f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val textW = txtPaint.measureText(label)
        val padH = 10f
        val boxH = 26f
        val halfW = textW / 2f + padH
        val cx = x.coerceIn(halfW + 8f, 1440f - halfW - 8f)
        val rect = RectF(cx - halfW, bottomY - boxH, cx + halfW, bottomY)
        val bg = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            this.color = Color.argb(242, 255, 255, 255)
            style = Paint.Style.FILL
        }
        val border = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            this.color = color
            style = Paint.Style.STROKE
            strokeWidth = 2f
        }
        canvas.drawRoundRect(rect, 5f, 5f, bg)
        canvas.drawRoundRect(rect, 5f, 5f, border)
        canvas.drawText(label, cx - textW / 2f, bottomY - 7f, txtPaint)
    }

    private fun drawStatsTable(
        canvas: Canvas,
        width: Int,
        startY: Int,
        headerH: Int,
        rowH: Int,
        engineers: List<ManagerRoutesExportEngineer>
    ) {
        val marginX = 24f
        val colWidths = floatArrayOf(432f, 150f, 160f, 175f, 175f, 140f, 160f)
        val headers = arrayOf("Инженер", "Всего", "В работе", "Выполнено", "Просрочено", "Точек", "Км")

        val borderPaint = Paint().apply {
            color = Color.parseColor("#94A3B8")
            style = Paint.Style.STROKE
            strokeWidth = 1.5f
        }
        val headerBg = Paint().apply {
            color = Color.parseColor("#E2E8F0")
            style = Paint.Style.FILL
        }
        val headerTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 18f
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val cellTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 17f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
        }
        val cellBoldPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 17f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }

        // Header row
        var curX = marginX
        val headerTop = startY.toFloat()
        val headerBot = headerTop + headerH
        for (i in headers.indices) {
            val w = colWidths[i]
            canvas.drawRect(curX, headerTop, curX + w, headerBot, headerBg)
            canvas.drawRect(curX, headerTop, curX + w, headerBot, borderPaint)
            canvas.drawText(headers[i], curX + w / 2f, headerTop + 28f, headerTextPaint)
            curX += w
        }

        var curY = headerBot
        if (engineers.isEmpty()) {
            val emptyRect = RectF(marginX, curY, width - marginX, curY + rowH)
            canvas.drawRect(emptyRect, borderPaint)
            cellTextPaint.textAlign = Paint.Align.CENTER
            canvas.drawText("Нет данных по выбранным инженерам", width / 2f, curY + 25f, cellTextPaint)
            curY += rowH
        } else {
            engineers.forEachIndexed { idx, eng ->
                val rowBg = Paint().apply {
                    color = if (idx % 2 == 0) Color.WHITE else Color.parseColor("#F8FAFC")
                    style = Paint.Style.FILL
                }
                val dotColor = resolveEngineerColor(eng, idx)
                val values = arrayOf(
                    eng.fio.ifBlank { eng.login },
                    eng.totalCount.toString(),
                    eng.inProgressCount.toString(),
                    eng.completedCount.toString(),
                    eng.overdueCount.toString(),
                    eng.pointCount.toString(),
                    "%.1f".format(Locale.US, eng.distanceKm)
                )
                curX = marginX
                for (c in values.indices) {
                    val w = colWidths[c]
                    canvas.drawRect(curX, curY, curX + w, curY + rowH, rowBg)
                    canvas.drawRect(curX, curY, curX + w, curY + rowH, borderPaint)
                    if (c == 0) {
                        val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = dotColor }
                        canvas.drawRoundRect(
                            RectF(curX + 10f, curY + 13f, curX + 22f, curY + 25f),
                            3f,
                            3f,
                            dotPaint
                        )
                        cellTextPaint.textAlign = Paint.Align.LEFT
                        val truncated = ellipsizeText(values[c], cellTextPaint, w - 38f)
                        canvas.drawText(truncated, curX + 30f, curY + 25f, cellTextPaint)
                    } else {
                        cellTextPaint.textAlign = Paint.Align.CENTER
                        canvas.drawText(values[c], curX + w / 2f, curY + 25f, cellTextPaint)
                    }
                    curX += w
                }
                curY += rowH
            }
        }

        // Totals row
        val totalsBg = Paint().apply {
            color = Color.parseColor("#DBEAFE")
            style = Paint.Style.FILL
        }
        val totals = arrayOf(
            "Итого (${engineers.size})",
            engineers.sumOf { it.totalCount }.toString(),
            engineers.sumOf { it.inProgressCount }.toString(),
            engineers.sumOf { it.completedCount }.toString(),
            engineers.sumOf { it.overdueCount }.toString(),
            engineers.sumOf { it.pointCount }.toString(),
            "%.1f".format(Locale.US, engineers.sumOf { it.distanceKm })
        )
        curX = marginX
        for (c in totals.indices) {
            val w = colWidths[c]
            canvas.drawRect(curX, curY, curX + w, curY + rowH, totalsBg)
            canvas.drawRect(curX, curY, curX + w, curY + rowH, borderPaint)
            if (c == 0) {
                cellBoldPaint.textAlign = Paint.Align.LEFT
                canvas.drawText(totals[c], curX + 12f, curY + 25f, cellBoldPaint)
            } else {
                cellBoldPaint.textAlign = Paint.Align.CENTER
                canvas.drawText(totals[c], curX + w / 2f, curY + 25f, cellBoldPaint)
            }
            curX += w
        }
    }

    private fun drawFooter(canvas: Canvas, width: Int, topY: Int, footerH: Int) {
        val bg = Paint().apply { color = Color.parseColor("#F1F5F9") }
        canvas.drawRect(0f, topY.toFloat(), width.toFloat(), (topY + footerH).toFloat(), bg)
        val txt = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#334155")
            textSize = 15f
        }
        canvas.drawText(
            "IntraService Mobile ${BuildConfig.VERSION_NAME} - Отчет сформирован автоматически",
            28f,
            topY + 30f,
            txt
        )
    }

    private fun ellipsizeText(text: String, paint: Paint, maxWidth: Float): String {
        if (paint.measureText(text) <= maxWidth) return text
        var trimmed = text
        while (trimmed.length > 3 && paint.measureText("$trimmed...") > maxWidth) {
            trimmed = trimmed.dropLast(1)
        }
        return "$trimmed..."
    }

    private fun resolveEngineerColor(eng: ManagerRoutesExportEngineer, index: Int): Int {
        val hex = eng.colorHex.trim()
        if (hex.startsWith("#") && (hex.length == 7 || hex.length == 9)) {
            runCatching { return Color.parseColor(hex) }
        }
        return ROUTE_PALETTE[index % ROUTE_PALETTE.size]
    }

    private fun isValidGeo(pt: ManagerRoutesExportPoint): Boolean {
        return pt.lat.isFinite() && pt.lon.isFinite() &&
            (abs(pt.lat) >= 0.0001 || abs(pt.lon) >= 0.0001)
    }

    private fun lonToTileX(lon: Double, zoom: Int): Double {
        val n = (1 shl zoom).toDouble()
        return (lon + 180.0) / 360.0 * n
    }

    private fun latToTileY(lat: Double, zoom: Int): Double {
        val clamped = lat.coerceIn(-85.0511, 85.0511)
        val rad = Math.toRadians(clamped)
        val n = (1 shl zoom).toDouble()
        return (1.0 - ln(tan(rad) + 1.0 / cos(rad)) / PI) / 2.0 * n
    }

    private fun chooseBestZoom(
        minLat: Double,
        maxLat: Double,
        minLon: Double,
        maxLon: Double,
        viewportW: Int,
        viewportH: Int
    ): Int {
        for (z in 16 downTo 3) {
            val dx = abs(lonToTileX(maxLon, z) - lonToTileX(minLon, z)) * 256.0
            val dy = abs(latToTileY(minLat, z) - latToTileY(maxLat, z)) * 256.0
            if (dx <= viewportW && dy <= viewportH) return z
        }
        return 3
    }

    internal fun computeOsmTileKeys(
        centerWorldX: Double,
        centerWorldY: Double,
        viewportW: Int,
        viewportH: Int,
        zoom: Int
    ): List<OsmTileKey> {
        val tileCount = 1 shl zoom
        val maxTileIdx = tileCount - 1
        val minTileX = floor((centerWorldX - viewportW / 2.0) / 256.0).toInt()
        val maxTileX = floor((centerWorldX + viewportW / 2.0 - 0.001) / 256.0).toInt()
        val minTileY = floor((centerWorldY - viewportH / 2.0) / 256.0).toInt().coerceIn(0, maxTileIdx)
        val maxTileY = floor((centerWorldY + viewportH / 2.0 - 0.001) / 256.0).toInt().coerceIn(0, maxTileIdx)
        val centerTileXF = centerWorldX / 256.0
        val centerTileYF = centerWorldY / 256.0
        val list = ArrayList<OsmTileKey>()
        for (tx in minTileX..maxTileX) {
            val wrappedX = ((tx % tileCount) + tileCount) % tileCount
            for (ty in minTileY..maxTileY) {
                list.add(OsmTileKey(tx = tx, ty = ty, wrappedX = wrappedX))
            }
        }
        return list
            .sortedBy { k ->
                val dx = (k.tx + 0.5) - centerTileXF
                val dy = (k.ty + 0.5) - centerTileYF
                dx * dx + dy * dy
            }
            .take(MAX_OSM_TILES)
    }

    private suspend fun fetchOsmTilesParallel(
        zoom: Int,
        tileKeys: List<OsmTileKey>
    ): Map<Pair<Int, Int>, Bitmap> {
        val uniqueTiles = tileKeys.map { it.wrappedX to it.ty }.distinct()
        if (uniqueTiles.isEmpty()) return emptyMap()
        val loaded = ConcurrentHashMap<Pair<Int, Int>, Bitmap>()
        val batchClosed = AtomicBoolean(false)
        withTimeoutOrNull(OSM_BATCH_TIMEOUT_MS) {
            coroutineScope {
                uniqueTiles.map { coord ->
                    async(Dispatchers.IO) {
                        if (!isActive || batchClosed.get()) return@async
                        val bmp = fetchOsmTile(zoom, coord.first, coord.second) ?: return@async
                        if (batchClosed.get()) {
                            bmp.recycle()
                        } else {
                            val prev = loaded.put(coord, bmp)
                            prev?.recycle()
                        }
                    }
                }.awaitAll()
            }
        }
        batchClosed.set(true)
        return loaded
    }

    private suspend fun fetchOsmTile(zoom: Int, x: Int, y: Int): Bitmap? {
        return withContext(Dispatchers.IO) {
            val url = runCatching { URL("https://tile.openstreetmap.org/$zoom/$x/$y.png") }.getOrNull()
                ?: return@withContext null
            val conn = runCatching {
                (url.openConnection() as HttpURLConnection).apply {
                    connectTimeout = OSM_TILE_CONNECT_TIMEOUT_MS
                    readTimeout = OSM_TILE_READ_TIMEOUT_MS
                    requestMethod = "GET"
                    setRequestProperty("User-Agent", "IntraServiceMobile/${BuildConfig.VERSION_NAME} (Android)")
                }
            }.getOrNull() ?: return@withContext null
            val job = coroutineContext[Job]
            val cancelHandle = job?.invokeOnCompletion { cause ->
                if (cause != null) {
                    runCatching { conn.disconnect() }
                }
            }
            try {
                if (!isActive) return@withContext null
                if (conn.responseCode !in 200..299) return@withContext null
                conn.inputStream.use { input -> BitmapFactory.decodeStream(input) }
            } catch (_: Throwable) {
                null
            } finally {
                cancelHandle?.dispose()
                runCatching { conn.disconnect() }
            }
        }
    }

    fun shareExportFile(
        context: Context,
        file: File,
        mimeType: String,
        caption: String,
        target: ShareTarget
    ) {
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            file
        )
        val baseIntent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_TEXT, caption)
            putExtra(Intent.EXTRA_SUBJECT, caption)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            if (context !is Activity) {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        }

        when (target) {
            ShareTarget.TELEGRAM -> {
                val pkg = TELEGRAM_PACKAGES.firstOrNull { isPackageResolvable(context, it, baseIntent) }
                if (pkg != null) {
                    val targeted = Intent(baseIntent).apply { setPackage(pkg) }
                    val launched = runCatching { context.startActivity(targeted) }.isSuccess
                    if (launched) return
                }
                Toast.makeText(context, "Telegram не найден - открыт общий выбор", Toast.LENGTH_SHORT).show()
                launchSystemChooser(context, baseIntent, caption)
            }

            ShareTarget.MAX -> {
                val maxReady = isPackageResolvable(context, MAX_PACKAGE, baseIntent)
                if (maxReady) {
                    val targeted = Intent(baseIntent).apply { setPackage(MAX_PACKAGE) }
                    val launched = runCatching { context.startActivity(targeted) }.isSuccess
                    if (launched) return
                }
                Toast.makeText(context, "MAX не найден - открыт общий выбор", Toast.LENGTH_SHORT).show()
                launchSystemChooser(context, baseIntent, caption)
            }

            ShareTarget.SYSTEM -> {
                launchSystemChooser(context, baseIntent, caption)
            }
        }
    }

    private fun isPackageResolvable(context: Context, pkg: String, templateIntent: Intent): Boolean {
        val pm = context.packageManager
        val probe = Intent(templateIntent).apply { setPackage(pkg) }
        return probe.resolveActivity(pm) != null || pm.getLaunchIntentForPackage(pkg) != null
    }

    private fun launchSystemChooser(context: Context, intent: Intent, caption: String) {
        val chooser = Intent.createChooser(intent, caption).apply {
            if (context !is Activity) {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        }
        context.startActivity(chooser)
    }
}
