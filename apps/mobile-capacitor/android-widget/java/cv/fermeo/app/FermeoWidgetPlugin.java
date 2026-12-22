package cv.fermeo.app;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "FermeoWidget")
public class FermeoWidgetPlugin extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(FermeoWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();
        editor.putString("farmName", call.getString("farmName", "Ferméo"));
        editor.putString("salesText", call.getString("salesText", "0"));
        editor.putString("expensesText", call.getString("expensesText", "0"));
        editor.putString("netText", call.getString("netText", "0"));
        editor.putString("alertsText", call.getString("alertsText", "Tout OK"));
        editor.putString("syncText", call.getString("syncText", "Synchronisé"));
        editor.apply();

        FermeoWidgetProvider.updateAllWidgets(ctx);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }
}
