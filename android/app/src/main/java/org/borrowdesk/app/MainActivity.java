package org.borrowdesk.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BorrowDeskDiscovery.class);
        registerPlugin(BorrowDeskContact.class);
        super.onCreate(savedInstanceState);
    }
}
