package org.borrowdesk.app;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "BorrowDeskDiscovery")
public class BorrowDeskDiscovery extends Plugin {
    @PluginMethod
    public void find(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            NsdManager manager = (NsdManager) getContext().getSystemService(Context.NSD_SERVICE);
            if (manager == null) {
                call.reject("Local server discovery is unavailable. Enter the laptop address manually.");
                return;
            }
            Finder finder = new Finder(manager, call);
            try {
                manager.discoverServices("_borrowdesk._tcp", NsdManager.PROTOCOL_DNS_SD, finder);
                finder.handler.postDelayed(finder.timeout, 6500);
            } catch (RuntimeException error) {
                call.reject("Could not start discovery. Connect to Wi-Fi or enter the laptop address manually.");
            }
        });
    }

    @SuppressWarnings("deprecation")
    private static class Finder implements NsdManager.DiscoveryListener {
        final NsdManager manager;
        final PluginCall call;
        final Handler handler = new Handler(Looper.getMainLooper());
        final Runnable timeout = () -> finish(null, "No BorrowDesk server found. Check Wi-Fi or enter the laptop address.");
        boolean finished;
        boolean resolving;

        Finder(NsdManager manager, PluginCall call) {
            this.manager = manager;
            this.call = call;
        }

        void finish(String address, String error) {
            if (finished) return;
            finished = true;
            handler.removeCallbacks(timeout);
            try { manager.stopServiceDiscovery(this); } catch (RuntimeException ignored) {}
            if (address == null) call.reject(error);
            else {
                JSObject result = new JSObject();
                result.put("address", address);
                call.resolve(result);
            }
        }

        @Override public void onDiscoveryStarted(String type) {}
        @Override public void onDiscoveryStopped(String type) {}
        @Override public void onStopDiscoveryFailed(String type, int code) {}
        @Override public void onServiceLost(NsdServiceInfo service) {}
        @Override public void onStartDiscoveryFailed(String type, int code) {
            handler.post(() -> finish(null, "Discovery failed. Enter the laptop address manually."));
        }

        @Override public void onServiceFound(NsdServiceInfo service) {
            handler.post(() -> {
                if (finished || resolving || !service.getServiceName().startsWith("BorrowDesk")) return;
                resolving = true;
                try {
                    manager.resolveService(service, new NsdManager.ResolveListener() {
                        @Override public void onResolveFailed(NsdServiceInfo info, int code) {
                            handler.post(() -> resolving = false);
                        }
                        @Override public void onServiceResolved(NsdServiceInfo info) {
                            handler.post(() -> {
                                byte[] tlsName = info.getAttributes().get("tlsName");
                                if (tlsName != null) {
                                    String hostname = new String(tlsName, StandardCharsets.US_ASCII);
                                    if (hostname.matches("[a-zA-Z0-9.-]+")) {
                                        finish("https://" + hostname + ":" + info.getPort(), null);
                                        return;
                                    }
                                }
                                InetAddress host = info.getHost();
                                byte[] explicit = info.getAttributes().get("address");
                                if (explicit != null) {
                                    String candidate = new String(explicit, StandardCharsets.US_ASCII);
                                    if (candidate.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) {
                                        try { host = InetAddress.getByName(candidate); } catch (Exception ignored) {}
                                    }
                                }
                                if (host == null || !host.isSiteLocalAddress() || host.getHostAddress().contains(":")) {
                                    resolving = false;
                                    return;
                                }
                                finish("http://" + host.getHostAddress() + ":" + info.getPort(), null);
                            });
                        }
                    });
                } catch (RuntimeException error) {
                    resolving = false;
                }
            });
        }
    }
}
