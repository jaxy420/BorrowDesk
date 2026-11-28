package org.borrowdesk.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BorrowDeskContact")
public class BorrowDeskContact extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        String number = call.getString("number", "");
        String mode = call.getString("mode", "");
        if (!number.matches("\\+?[0-9]{7,20}") || (!mode.equals("tel") && !mode.equals("sms"))) {
            call.reject("Contact information is unavailable.");
            return;
        }
        Intent intent = mode.equals("tel")
            ? new Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null))
            : new Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", number, null)).putExtra("sms_body", call.getString("message", ""));
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException ex) {
            call.reject("No phone or messaging app is available.");
        }
    }
}
