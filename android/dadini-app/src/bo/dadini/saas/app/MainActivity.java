package bo.dadini.saas.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.provider.MediaStore;
import android.util.Base64;
import org.json.JSONObject;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;

import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.JavascriptInterface;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.util.HashSet;
import java.util.Set;

/**
 * Aplicación Android de DADINI SaaS.
 *
 * Carga el sistema publicado dentro de un WebView seguro. La interfaz, los
 * módulos, los roles y los permisos son exactamente los del SaaS: toda la
 * lógica vive en el backend y en la web, la app solo la muestra en el móvil.
 */
public class MainActivity extends Activity {

    private static final String SITE_URL = "https://dadini-saas.onrender.com";
    private static final String SITE_HOST = "dadini-saas.onrender.com";
    private static final int FILE_CHOOSER_REQUEST = 4321;
    private static final int CAMARA_REQUEST = 4322;
    private static final int PERMISOS_REQUEST = 1001;

    private WebView webView;
    private LinearLayout loadingView;
    private LinearLayout errorView;
    private TextView loadingText;
    private ValueCallback<Uri[]> filePathCallback;
    private boolean fotoDesdePuente;
    private Runnable splashTimeout;
    private Location ultimaUbicacion;
    private String proveedorUbicacion;
    private java.io.File fotoCamaraActual;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);


        Window window = getWindow();
        window.setStatusBarColor(Color.parseColor("#061C33"));
        window.setNavigationBarColor(Color.WHITE);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);

        // ---------- WebView: interfaz completa del SaaS ----------
        crearCanalNotificaciones();
        webView = new WebView(this);
        webView.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void notificar(String titulo, String detalle, String url) {
                mostrarNotificacion(titulo, detalle, url);
            }

            // Ubicación nativa: los WebView de algunos equipos (Infinix) no
            // responden navigator.geolocation aunque el permiso esté concedido.
            @JavascriptInterface
            public String ubicacion() {
                return ubicacionNativa();
            }

            // Abre la cámara directamente y devuelve la foto por data URL.
            @JavascriptInterface
            public void tomarFoto() {
                abrirCamara(true);
            }
        }, "DadiniBridge");
        webView.setBackgroundColor(Color.WHITE);
        root.addView(webView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        // Los window.open() del SaaS (WhatsApp, mapas) se abren dentro del mismo
        // WebView y se interceptan en shouldOverrideUrlLoading → abrirUrlExterna:
        // ninguna ventana emergente puede mostrar un origen que no sea el SaaS.
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        // Tablas anchas y reportes se pueden ampliar con pellizco en tablet.
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setRenderPriority(WebSettings.RenderPriority.HIGH);
        settings.setGeolocationEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " DadiniSaasApp/21.0.9");

        // Los service workers vienen desactivados en WebView. Se habilitan con
        // un ServiceWorkerClient que delega las peticiones a la red.
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.N) {
            android.webkit.ServiceWorkerController.getInstance().setServiceWorkerClient(
                new android.webkit.ServiceWorkerClient() {
                    @Override
                    public android.webkit.WebResourceResponse shouldInterceptRequest(
                            android.webkit.WebResourceRequest request) {
                        return null;
                    }
                });
        }

        CookieManager.getInstance().setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= 21) {
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);
        }

        // ---------- Splash con logo en miniatura ----------
        loadingView = new LinearLayout(this);
        loadingView.setOrientation(LinearLayout.VERTICAL);
        loadingView.setGravity(Gravity.CENTER);
        loadingView.setBackgroundColor(Color.parseColor("#061C33"));

        ImageView logo = new ImageView(this);
        logo.setImageResource(logoResource());
        logo.setAdjustViewBounds(true);
        loadingView.addView(logo, new LinearLayout.LayoutParams(190, 166));

        ProgressBar progressBar = new ProgressBar(this);
        progressBar.setIndeterminate(true);
        LinearLayout.LayoutParams barParams = new LinearLayout.LayoutParams(80, 80);
        barParams.topMargin = 12;
        loadingView.addView(progressBar, barParams);

        loadingText = new TextView(this);
        loadingText.setText("Cargando DADINI SaaS...\nPrimera carga: puede tardar cerca de 1 minuto.");
        loadingText.setTextColor(Color.WHITE);
        loadingText.setTextSize(13);
        loadingText.setGravity(Gravity.CENTER);
        loadingText.setPadding(0, 18, 0, 0);
        loadingView.addView(loadingText);

        root.addView(loadingView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // ---------- Pantalla de error ----------
        errorView = new LinearLayout(this);
        errorView.setOrientation(LinearLayout.VERTICAL);
        errorView.setGravity(Gravity.CENTER);
        errorView.setBackgroundColor(Color.WHITE);
        errorView.setVisibility(View.GONE);

        ImageView errorLogo = new ImageView(this);
        errorLogo.setImageResource(logoResource());
        errorLogo.setAdjustViewBounds(true);
        errorView.addView(errorLogo, new LinearLayout.LayoutParams(220, 195));

        TextView errorTitle = new TextView(this);
        errorTitle.setText("No se pudo conectar");
        errorTitle.setTextColor(Color.parseColor("#061C33"));
        errorTitle.setTextSize(19);
        errorTitle.setGravity(Gravity.CENTER);

        TextView errorText = new TextView(this);
        errorText.setText("Revisa tu conexión a internet e inténtalo de nuevo.");
        errorText.setTextColor(Color.parseColor("#64748B"));
        errorText.setTextSize(13);
        errorText.setGravity(Gravity.CENTER);
        errorText.setPadding(48, 12, 48, 24);

        Button retry = new Button(this);
        retry.setText("Reintentar");
        retry.setBackgroundColor(Color.parseColor("#FF6500"));
        retry.setTextColor(Color.WHITE);
        retry.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                errorView.setVisibility(View.GONE);
                loadingView.setVisibility(View.VISIBLE);
                webView.loadUrl(SITE_URL);
            }
        });

        errorView.addView(errorTitle);
        errorView.addView(errorText);
        errorView.addView(retry);
        root.addView(errorView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        setContentView(root);

        // ---------- Permisos en tiempo de ejecución ----------
        solicitarPermisos();

        // Si el servidor está despertando, lo indicamos en pantalla.
        new Handler().postDelayed(new Runnable() {
            @Override
            public void run() {
                if (loadingView.getVisibility() == View.VISIBLE) {
                    loadingText.setText("El servidor se está despertando.\nPuede tardar cerca de 1 minuto.");
                }
            }
        }, 20000);

        // Sin timeout, un 503 del arranque en frío o un restoreState vacío
        // dejaban la pantalla de carga visible para siempre.
        splashTimeout = new Runnable() {
            @Override
            public void run() {
                if (loadingView.getVisibility() == View.VISIBLE) mostrarError();
            }
        };
        new Handler().postDelayed(splashTimeout, 45000);

        // ---------- Navegación ----------
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return abrirUrlExterna(url);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return abrirUrlExterna(request.getUrl().toString());
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {

            }

            @Override
            public void onPageFinished(WebView view, String url) {
                webView.removeCallbacks(splashTimeout);
                loadingView.setVisibility(View.GONE);
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse respuesta) {
                if (request.isForMainFrame() && respuesta != null && respuesta.getStatusCode() >= 500) {
                    webView.removeCallbacks(splashTimeout);
                    mostrarError();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {

                if (request.isForMainFrame()) mostrarError();
            }

            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                if (Build.VERSION.SDK_INT < 23) mostrarError();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                String origin = request.getOrigin() == null ? "" : request.getOrigin().toString();
                if (!esOrigenPermitido(origin)) {
                    request.deny();
                    return;
                }
                // Solo se concede la cámara, que es lo que usa el escáner.
                Set<String> concedidos = new HashSet<>();
                for (String recurso : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(recurso)) {
                        concedidos.add(recurso);
                    }
                }
                if (concedidos.isEmpty()) request.deny();
                else request.grant(concedidos.toArray(new String[0]));
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(final String origin,
                                                           final GeolocationPermissions.Callback callback) {
                callback.invoke(origin, esOrigenPermitido(origin), true);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try {
                    // capture="environment": abrir la cámara directo, sin galería.
                    if (params.isCaptureEnabled()) { abrirCamara(false); return true; }
                    startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            String inicial = SITE_URL;
            Uri dato = getIntent().getData();
            if (dato != null && esDelSitio(dato.toString())) inicial = dato.toString();
            webView.loadUrl(inicial);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        Uri dato = intent.getData();
        if (webView != null && dato != null && esDelSitio(dato.toString())) {
            webView.loadUrl(dato.toString());
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeCallbacks(splashTimeout);
            webView.destroy();
        }
        super.onDestroy();
    }

    @SuppressLint("InlinedApi")
    private void solicitarPermisos() {
        String[] permisos = {
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.CAMERA,
            Manifest.permission.READ_CONTACTS,
            Build.VERSION.SDK_INT >= 33 ? Manifest.permission.POST_NOTIFICATIONS : Manifest.permission.READ_EXTERNAL_STORAGE,
            Build.VERSION.SDK_INT >= 33
                ? Manifest.permission.READ_MEDIA_IMAGES
                : Manifest.permission.READ_EXTERNAL_STORAGE
        };
        java.util.List<String> faltan = new java.util.ArrayList<String>();
        for (String permiso : permisos) {
            if (checkSelfPermission(permiso) != PackageManager.PERMISSION_GRANTED) faltan.add(permiso);
        }
        if (!faltan.isEmpty()) requestPermissions(faltan.toArray(new String[0]), PERMISOS_REQUEST);
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) iniciarUbicacion();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != PERMISOS_REQUEST) return;
        boolean ubicacion = false;
        boolean camara = false;
        for (int i = 0; i < permissions.length; i++) {
            boolean concedido = grantResults.length > i && grantResults[i] == PackageManager.PERMISSION_GRANTED;
            if (Manifest.permission.ACCESS_FINE_LOCATION.equals(permissions[i]) && concedido) ubicacion = true;
            if (Manifest.permission.CAMERA.equals(permissions[i]) && !concedido) camara = true;
        }
        if (ubicacion) iniciarUbicacion();
        if (camara) Toast.makeText(this, "Sin permiso de cámara: el escáner no podrá leer códigos.", Toast.LENGTH_LONG).show();
    }

    // Pedir fixes frescos en segundo plano en vez de fiarse solo de
    // getLastKnownLocation(), que puede tener horas de antigüedad.
    @SuppressLint("MissingPermission")
    private void iniciarUbicacion() {
        try {
            LocationManager manager = (LocationManager) getSystemService(LOCATION_SERVICE);
            if (manager == null) return;
            String proveedor = manager.isProviderEnabled(LocationManager.GPS_PROVIDER)
                ? LocationManager.GPS_PROVIDER : LocationManager.NETWORK_PROVIDER;
            proveedorUbicacion = proveedor;
            manager.requestLocationUpdates(proveedor, 2000, 5, new LocationListener() {
                @Override public void onLocationChanged(Location location) { ultimaUbicacion = location; }
                @Override public void onStatusChanged(String proveedor, int estado, android.os.Bundle extras) { }
                @Override public void onProviderEnabled(String proveedor) { }
                @Override public void onProviderDisabled(String proveedor) { }
            }, getMainLooper());
        } catch (Exception ignorado) { }
    }

    @SuppressLint("MissingPermission")
    private String ubicacionNativa() {
        try {
            LocationManager manager = (LocationManager) getSystemService(LOCATION_SERVICE);
            if (manager == null) return null;
            Location mejor = ultimaUbicacion;
            if (mejor == null || System.currentTimeMillis() - mejor.getTime() > 60000) {
                Location fresca = manager.getLastKnownLocation(LocationManager.GPS_PROVIDER);
                if (fresca != null && (mejor == null || fresca.getTime() > mejor.getTime())) mejor = fresca;
                proveedorUbicacion = LocationManager.GPS_PROVIDER;
            }
            // Una posición vieja o con poca precisión se descarta: el frontend
            // continúa su ciclo de lecturas hasta lograr <= 30 m.
            if (mejor == null || System.currentTimeMillis() - mejor.getTime() > 60000) return null;
            JSONObject json = new JSONObject();
            json.put("latitud", Math.round(mejor.getLatitude() * 1e6) / 1e6);
            json.put("longitud", Math.round(mejor.getLongitude() * 1e6) / 1e6);
            json.put("precision", Math.round(mejor.getAccuracy()));
            json.put("edad_ms", System.currentTimeMillis() - mejor.getTime());
            json.put("origen", LocationManager.NETWORK_PROVIDER.equals(proveedorUbicacion) ? "red" : "gps");
            return json.toString();
        } catch (Exception error) {
            return null;
        }
    }

    private void abrirCamara(boolean desdePuente) {
        java.io.File carpeta = new java.io.File(getCacheDir(), "camera");
        if (!carpeta.exists()) carpeta.mkdirs();
        fotoCamaraActual = new java.io.File(carpeta, "foto-" + System.currentTimeMillis() + ".jpg");
        Intent camara = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        // Sin EXTRA_OUTPUT Android devuelve solo un thumbnail de baja calidad.
        Uri destino = DadiniFileProvider.uriPara(fotoCamaraActual);
        camara.putExtra(MediaStore.EXTRA_OUTPUT, destino);
        camara.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (camara.resolveActivity(getPackageManager()) == null) {
            fotoCamaraActual = null;
            if (desdePuente) webView.evaluateJavascript("window.__dadiniFoto&&window.__dadiniFoto('')", null);
            else if (filePathCallback != null) { filePathCallback.onReceiveValue(null); filePathCallback = null; }
            return;
        }
        fotoDesdePuente = desdePuente;
        startActivityForResult(camara, CAMARA_REQUEST);
    }

    @SuppressLint("MissingPermission")
    private String fotoComoDataUrl(Intent datos) {
        try {
            Bitmap foto = null;
            if (fotoCamaraActual != null && fotoCamaraActual.exists()) {
                foto = BitmapFactory.decodeFile(fotoCamaraActual.getAbsolutePath());
            }
            if (foto == null && datos != null && datos.getExtras() != null
                && datos.getExtras().get("data") instanceof Bitmap) {
                foto = (Bitmap) datos.getExtras().get("data");
            }
            fotoCamaraActual = null;
            if (foto == null) return "";
            int lado = 1000;
            float escala = Math.min(1f, (float) lado / Math.max(foto.getWidth(), foto.getHeight()));
            Bitmap reducida = Bitmap.createScaledBitmap(foto,
                Math.max(1, Math.round(foto.getWidth() * escala)),
                Math.max(1, Math.round(foto.getHeight() * escala)), true);
            java.io.ByteArrayOutputStream salida = new java.io.ByteArrayOutputStream();
            reducida.compress(Bitmap.CompressFormat.JPEG, 80, salida);
            return "data:image/jpeg;base64," + Base64.encodeToString(salida.toByteArray(), Base64.NO_WRAP);
        } catch (Exception error) {
            return "";
        }
    }

    private void mostrarError() {
        loadingView.setVisibility(View.GONE);
        errorView.setVisibility(View.VISIBLE);
    }

    // Se resuelve por nombre para no depender de la generación de R.java.
    private int logoResource() {
        return getResources().getIdentifier("splash_logo", "drawable", getPackageName());
    }

    private void crearCanalNotificaciones() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel canal = new NotificationChannel(
                "dadini_avisos", "Avisos DADINI", NotificationManager.IMPORTANCE_DEFAULT);
            canal.setDescription("Cobranzas, rutas e incidencias del sistema DADINI");
            NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (manager != null) manager.createNotificationChannel(canal);
        }
    }

    private void mostrarNotificacion(String titulo, String detalle, String url) {
        if (Build.VERSION.SDK_INT >= 33
            && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        String destino = esDelSitio(url) ? url : SITE_URL;
        int id = destino.hashCode();
        // Intent explícito a MainActivity: antes se usaba ACTION_VIEW con el
        // paquete propio, pero no había intent-filter VIEW y el tap no abría nada.
        Intent intent = new Intent(this, MainActivity.class);
        intent.setData(Uri.parse(destino));
        intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(this, id, intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= 26) builder = new Notification.Builder(this, "dadini_avisos");
        else builder = new Notification.Builder(this);
        Notification aviso = builder
            .setSmallIcon(android.R.drawable.stat_notify_chat)
            .setContentTitle(titulo == null ? "DADINI SaaS" : titulo)
            .setContentText(detalle == null ? "" : detalle)
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build();
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager != null) manager.notify(id, aviso);
    }

    private boolean esDelSitio(String url) {
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        return "https".equalsIgnoreCase(uri.getScheme())
            && SITE_HOST.equalsIgnoreCase(uri.getHost() == null ? "" : uri.getHost());
    }

    private boolean esOrigenPermitido(String origin) {
        return esDelSitio(origin);
    }

    /** Mantiene el SaaS dentro de la app y abre WhatsApp/teléfono/correo en su app nativa. */
    private boolean abrirUrlExterna(String url) {
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();

        if ("http".equals(scheme) || "https".equals(scheme)) {
            if (SITE_HOST.equals(host)) return false;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception ignored) {
                // Sin app compatible: no hacer nada.
            }
            return true;
        }

        if ("tel".equals(scheme) || "mailto".equals(scheme) || "whatsapp".equals(scheme)
                || "intent".equals(scheme) || "market".equals(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception ignored) {
                // Sin app compatible: no hacer nada.
            }
            return true;
        }

        return false;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == CAMARA_REQUEST) {
            java.io.File fotoTomada = fotoCamaraActual;
            String imagen = fotoComoDataUrl(data);
            if (fotoDesdePuente) {
                webView.evaluateJavascript("(function(){var f=window.__dadiniFoto;window.__dadiniFoto=null;if(f)f(" + JSONObject.quote(imagen) + ")})()", null);
            } else if (filePathCallback != null) {
                Uri resultado = null;
                if (resultCode == RESULT_OK && data != null) {
                    resultado = data.getData();
                    if (resultado == null && fotoTomada != null && fotoTomada.exists()) {
                        resultado = DadiniFileProvider.uriPara(fotoTomada);
                    }
                    if (resultado == null && data.getExtras() != null
                        && data.getExtras().get("data") instanceof Bitmap) {
                        try {
                            java.io.File archivo = new java.io.File(getCacheDir(), "camara_" + System.currentTimeMillis() + ".jpg");
                            java.io.OutputStream salida = new java.io.FileOutputStream(archivo);
                            ((Bitmap) data.getExtras().get("data")).compress(Bitmap.CompressFormat.JPEG, 85, salida);
                            salida.close();
                            resultado = Uri.fromFile(archivo);
                        } catch (Exception ignorado) { }
                    }
                }
                filePathCallback.onReceiveValue(resultado == null ? null : new Uri[]{resultado});
                filePathCallback = null;
            }
            fotoDesdePuente = false;
            return;
        }
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback == null) return;
            Uri[] results = null;

            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    results = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        results[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{ data.getData() };
                }
            }

            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}

