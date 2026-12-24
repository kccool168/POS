package com.seventeenpos.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ThermalPrinterPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(AttendanceGuardPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
