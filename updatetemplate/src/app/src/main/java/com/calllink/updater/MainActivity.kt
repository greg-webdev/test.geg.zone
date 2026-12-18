package com.calllink.updater

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val context = LocalContext.current
            val scope = rememberCoroutineScope()
            var updateHost by remember { mutableStateOf("pc.notgreg.space") }
            var updatePort by remember { mutableStateOf("5456") }
            var updateThreads by remember { mutableIntStateOf(8) }
            val updateState by AppUpdater.state.collectAsState()

            LaunchedEffect(Unit) {
                AppUpdater.restoreSavedState(context)
            }

            val animatedProgress by animateFloatAsState(
                targetValue = updateState.progress.coerceIn(0f, 1f),
                animationSpec = tween(120, easing = LinearEasing),
                label = "prog"
            )

            val runUpdateCheck = {
                if (!updateState.isRunning) {
                    AppUpdater.setChecking()
                    val host = updateHost.trim().ifEmpty { "pc.notgreg.space" }
                    val port = updatePort.toIntOrNull()?.coerceIn(1, 65535) ?: 5456
                    scope.launch {
                        when (val res = AppUpdater.checkForUpdate(context, host, port)) {
                            is UpdateCheckResult.UpToDate -> {
                                AppUpdater.setStatus(0f, "v${AppUpdater.currentVersionCode(context)}", running = false)
                            }
                            is UpdateCheckResult.Failed -> {
                                AppUpdater.setStatus(updateState.progress, res.message, running = false)
                            }
                            is UpdateCheckResult.Available -> {
                                AppUpdater.setStatus(updateState.progress, "0.0%", running = true, changelog = res.changelog)
                                AppUpdater.startBackgroundDownload(context, res.apkUrl, res.versionCode, updateThreads)
                            }
                        }
                    }
                }
            }

            val fieldColors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = Color(0xFFFAFAFA),
                unfocusedTextColor = Color(0xFFFAFAFA),
                focusedBorderColor = Color(0xFFFAFAFA),
                unfocusedBorderColor = Color(0xFF27272A),
                focusedLabelColor = Color(0xFFA1A1AA),
                unfocusedLabelColor = Color(0xFF71717A)
            )

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xFF09090B))
                    .statusBarsPadding()
                    .navigationBarsPadding()
                    .padding(20.dp),
                verticalArrangement = Arrangement.Center
            ) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = updateHost,
                        onValueChange = { updateHost = it },
                        label = { Text("Update Host") },
                        singleLine = true,
                        colors = fieldColors,
                        modifier = Modifier.weight(0.68f)
                    )
                    OutlinedTextField(
                        value = updatePort,
                        onValueChange = { updatePort = it.filter { c -> c.isDigit() } },
                        label = { Text("Port") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        colors = fieldColors,
                        modifier = Modifier.weight(0.32f)
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(2.dp))
                        .background(Color(0xFF141417))
                        .border(1.dp, Color(0xFF27272A), RoundedCornerShape(2.dp))
                        .padding(horizontal = 14.dp, vertical = 10.dp)
                ) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Update Streams", color = Color(0xFFFAFAFA), fontSize = 13.sp)
                        Text("${updateThreads}x", color = Color(0xFFA1A1AA), fontSize = 12.sp)
                    }
                    Slider(
                        value = updateThreads.toFloat(),
                        onValueChange = { updateThreads = it.toInt().coerceIn(1, 16) },
                        valueRange = 1f..16f,
                        steps = 14,
                        colors = SliderDefaults.colors(
                            thumbColor = Color(0xFFFAFAFA),
                            activeTrackColor = Color(0xFF22C55E),
                            inactiveTrackColor = Color(0xFF27272A)
                        )
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp)
                            .clip(RoundedCornerShape(2.dp))
                            .background(Color(0xFF141417))
                            .border(1.dp, Color(0xFF27272A), RoundedCornerShape(2.dp))
                            .clickable {
                                if (updateState.isRunning) return@clickable
                                if (updateState.statusText == "Ready" && AppUpdater.hasReadyApk(context)) {
                                    AppUpdater.launchInstaller(context)
                                    return@clickable
                                }
                                runUpdateCheck()
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        if (animatedProgress > 0f) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.CenterStart)
                                    .fillMaxHeight()
                                    .fillMaxWidth(animatedProgress)
                                    .background(Color(0xFF22C55E))
                            )
                        }
                        Text(
                            text = updateState.statusText ?: "Update",
                            color = Color(0xFFFAFAFA),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium,
                            style = TextStyle(fontFeatureSettings = "tnum")
                        )
                    }

                    if (updateState.statusText == "Ready" && !updateState.isRunning) {
                        Box(
                            modifier = Modifier
                                .size(48.dp)
                                .clip(RoundedCornerShape(2.dp))
                                .background(Color(0xFF141417))
                                .border(1.dp, Color(0xFF27272A), RoundedCornerShape(2.dp))
                                .clickable {
                                    AppUpdater.clearReadyApk(context)
                                    runUpdateCheck()
                                },
                            contentAlignment = Alignment.Center
                        ) { Text("↻", color = Color(0xFFFAFAFA), fontSize = 18.sp) }
                    }
                }

                if (updateState.changelog.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(2.dp))
                            .background(Color(0xFF141417))
                            .border(1.dp, Color(0xFF27272A), RoundedCornerShape(2.dp))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        updateState.changelog.forEach { line ->
                            Text("• $line", color = Color(0xFFA1A1AA), fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}

