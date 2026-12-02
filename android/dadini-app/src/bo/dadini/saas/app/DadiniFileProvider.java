package bo.dadini.saas.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.UriMatcher;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;

// Proveedor interno para entregar al WebView las fotos tomadas con la cámara.
// ACTION_IMAGE_CAPTURE exige una content:// URI (file:// falla desde API 24).
// No dependemos de AndroidX: es un ContentProvider mínimo dentro del paquete.
public class DadiniFileProvider extends ContentProvider {
    private static final String AUTORIDAD = "bo.dadini.saas.app.fileprovider";
    private static final UriMatcher MATCHER = new UriMatcher(UriMatcher.NO_MATCH);

    static {
        MATCHER.addURI(AUTORIDAD, "camera/*", 1);
    }

    public static Uri uriPara(File archivo) {
        return Uri.parse("content://" + AUTORIDAD + "/camera/" + archivo.getName());
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String modo) throws FileNotFoundException {
        if (MATCHER.match(uri) != 1) throw new FileNotFoundException(uri.toString());
        File carpeta = new File(getContext().getCacheDir(), "camera");
        File archivo = new File(carpeta, uri.getLastPathSegment());
        if (!archivo.exists()) throw new FileNotFoundException(archivo.getPath());
        return ParcelFileDescriptor.open(archivo, ParcelFileDescriptor.MODE_READ_WRITE);
    }

    @Override
    public Cursor query(Uri uri, String[] columnas, String seleccion, String[] args, String orden) { return null; }

    @Override
    public String getType(Uri uri) { return "image/jpeg"; }

    @Override
    public Uri insert(Uri uri, ContentValues valores) { return null; }

    @Override
    public int delete(Uri uri, String seleccion, String[] args) { return 0; }

    @Override
    public int update(Uri uri, ContentValues valores, String seleccion, String[] args) { return 0; }
}
