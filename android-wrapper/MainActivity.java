package com.tankrush.game;

import android.Manifest;
import android.content.pm.PackageManager;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.ArrayList;
import java.util.List;

/**
 * Tank Rush Capacitor MainActivity.
 * - Unlocks WebView media autoplay without blocking incoming WebRTC audio.
 * - Routes voice chat audio to the device speakerphone (MODE_IN_COMMUNICATION).
 * - Explicitly grants WebView PermissionRequest.RESOURCE_AUDIO_CAPTURE after
 *   ensuring Android runtime RECORD_AUDIO permission is granted.
 */
public class MainActivity extends BridgeActivity {
    private static final int REQ_RECORD_AUDIO = 4091;
    private PermissionRequest pendingAudioPermissionRequest = null;

    // TANK_RUSH_VOICE_AUDIO_SETUP
    private void configureVoiceAudio() {
        try {
            setVolumeControlStream(AudioManager.STREAM_MUSIC);
            if (this.bridge != null && this.bridge.getWebView() != null) {
                WebView webView = this.bridge.getWebView();
                WebSettings ws = webView.getSettings();
                ws.setMediaPlaybackRequiresUserGesture(false);
                webView.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                    @Override
                    public void onPermissionRequest(final PermissionRequest request) {
                        runOnUiThread(() -> handleWebPermissionRequest(request));
                    }
                });
            }
            AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
            if (am != null) {
                am.setMode(AudioManager.MODE_IN_COMMUNICATION);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    for (AudioDeviceInfo dev : am.getAvailableCommunicationDevices()) {
                        if (dev.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) {
                            am.setCommunicationDevice(dev);
                            break;
                        }
                    }
                } else {
                    am.setSpeakerphoneOn(true);
                }
            }
        } catch (Exception ignored) {}
    }

    private void handleWebPermissionRequest(final PermissionRequest request) {
        if (request == null) return;
        boolean wantsAudio = false;
        String[] resources = request.getResources();
        if (resources != null) {
            for (String res : resources) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                    wantsAudio = true;
                    break;
                }
            }
        }
        if (!wantsAudio) {
            request.deny();
            return;
        }
        boolean granted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED;

        if (granted) {
            request.grant(new String[]{ PermissionRequest.RESOURCE_AUDIO_CAPTURE });
        } else {
            pendingAudioPermissionRequest = request;
            ActivityCompat.requestPermissions(
                this,
                new String[]{ Manifest.permission.RECORD_AUDIO },
                REQ_RECORD_AUDIO
            );
        }
    }

    @Override
    public void onRequestPermissionsResult(
        int requestCode,
        @NonNull String[] permissions,
        @NonNull int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_RECORD_AUDIO && pendingAudioPermissionRequest != null) {
            PermissionRequest req = pendingAudioPermissionRequest;
            pendingAudioPermissionRequest = null;
            boolean granted = grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted) {
                List<String> allow = new ArrayList<>();
                allow.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
                req.grant(allow.toArray(new String[0]));
            } else {
                req.deny();
            }
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureVoiceAudio();
    }

    @Override
    public void onResume() {
        super.onResume();
        configureVoiceAudio();
    }

    @Override
    public void onPause() {
        try {
            AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
            if (am != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    am.clearCommunicationDevice();
                } else {
                    am.setSpeakerphoneOn(false);
                }
                am.setMode(AudioManager.MODE_NORMAL);
            }
        } catch (Exception ignored) {}
        super.onPause();
    }
}
