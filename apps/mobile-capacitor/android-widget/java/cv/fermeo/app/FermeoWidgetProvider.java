package cv.fermeo.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class FermeoWidgetProvider extends AppWidgetProvider {
    public static final String PREFS_NAME = "fermeo_widget_prefs";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName widget = new ComponentName(context, FermeoWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(widget);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateAppWidget(context, manager, id);
            }
        }
    }

    private static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String farmName = prefs.getString("farmName", "Ferméo");
        String salesText = prefs.getString("salesText", "0");
        String expensesText = prefs.getString("expensesText", "0");
        String netText = prefs.getString("netText", "0");
        String alertsText = prefs.getString("alertsText", "Tout OK");
        String syncText = prefs.getString("syncText", "Ouvrez Ferméo pour synchroniser");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.fermeo_widget);
        views.setTextViewText(R.id.widget_farm_name, farmName);
        views.setTextViewText(R.id.widget_sales_val, salesText);
        views.setTextViewText(R.id.widget_expenses_val, expensesText);
        views.setTextViewText(R.id.widget_net_val, netText);
        views.setTextViewText(R.id.widget_alerts_pill, alertsText);
        views.setTextViewText(R.id.widget_sync_text, syncText);

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            context,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, pendingIntent);
        views.setOnClickPendingIntent(R.id.widget_open_btn, pendingIntent);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
