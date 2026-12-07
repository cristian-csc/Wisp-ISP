import { useState, useEffect, useMemo, useRef } from 'react';
import { View, ActivityIndicator, StyleSheet, TouchableOpacity, Text, Linking, Alert } from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { getMufas, getCajasNap, Mufa, CajaNap } from '@/services/api';
import { COLORS } from '@/theme/colors';
import { buildMapHtml, RADIO_COBERTURA_M, type ClientePin } from './mapaInfraestructuraHtml';

export type { ClientePin } from './mapaInfraestructuraHtml';
export { RADIO_COBERTURA_M } from './mapaInfraestructuraHtml';

type Props = {
  /** Marca además la casa de un cliente (para el técnico que va a instalar) */
  clientePin?: ClientePin | null;
  /** Dibuja el alcance de cada caja NAP: para saber dónde se puede vender */
  cobertura?: boolean;
  radioM?: number;
};

/**
 * Mapa de la planta externa (mufas y cajas NAP) con la ubicación en vivo de
 * quien lo mira. Con `cobertura` dibuja además el alcance de cada caja, que es
 * lo que la vendedora necesita para saber dónde puede ofrecer el servicio.
 */
export default function MapaInfraestructura({
  clientePin = null,
  cobertura = false,
  radioM = RADIO_COBERTURA_M,
}: Props) {
  const [mufas, setMufas] = useState<Mufa[]>([]);
  const [cajas, setCajas] = useState<CajaNap[]>([]);
  const [loading, setLoading] = useState(true);
  const webViewRef = useRef<WebView>(null);

  useEffect(() => {
    (async () => {
      try {
        const [m, c] = await Promise.all([getMufas(), getCajasNap()]);
        setMufas(m);
        setCajas(c);
      } catch {}
      setLoading(false);
    })();
  }, []);

  // Seguimiento de GPS en vivo mientras se camina — se actualiza el marcador
  // dentro del WebView por JS, nunca se reconstruye el HTML del mapa.
  useEffect(() => {
    let subscripcion: Location.LocationSubscription | null = null;
    let cancelado = false;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted' || cancelado) return;
      subscripcion = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 3000, distanceInterval: 5 },
        (pos) => {
          webViewRef.current?.injectJavaScript(
            `actualizarMiUbicacion(${pos.coords.latitude}, ${pos.coords.longitude}); true;`,
          );
        },
      );
    })();
    return () => {
      cancelado = true;
      subscripcion?.remove();
    };
  }, []);

  const html = useMemo(
    () => buildMapHtml(mufas, cajas, clientePin, cobertura, radioM),
    [mufas, cajas, clientePin?.lat, clientePin?.lng, clientePin?.nombre, cobertura, radioM],
  );

  // "Cómo llegar": abre la navegación con voz y flechas de Google Maps o Waze
  // hacia la casa del cliente, usando la ubicación actual como punto de partida.
  // Son enlaces https, así que funcionan tenga o no la app instalada (si no la
  // tiene, abre la versión web). Nosotros no dibujamos la ruta: guiar hasta la
  // puerta se lo dejamos a la app de mapas, que el técnico ya conoce.
  function comoLlegar() {
    if (!clientePin) return;
    const { lat, lng } = clientePin;
    const google = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
    const waze = `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
    const abrir = (url: string) =>
      Linking.openURL(url).catch(() => Alert.alert('No se pudo abrir', 'Instala Google Maps o Waze para usar la navegación.'));
    Alert.alert('Cómo llegar', `Navegar hasta la casa de ${clientePin.nombre}`, [
      { text: 'Google Maps', onPress: () => abrir(google) },
      { text: 'Waze', onPress: () => abrir(waze) },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  }

  if (loading) {
    return (
      <ActivityIndicator
        style={{ flex: 1, backgroundColor: COLORS.background }}
        color={COLORS.mutedForeground}
        size="large"
      />
    );
  }

  return (
    <View style={s.container}>
      <WebView
        ref={webViewRef}
        source={{ html }}
        style={{ flex: 1 }}
        onLoadEnd={() => webViewRef.current?.injectJavaScript('window.fixSize && window.fixSize(); true;')}
      />
      <TouchableOpacity
        style={s.centrarBtn}
        onPress={() => webViewRef.current?.injectJavaScript('centrarEnMi(); true;')}
      >
        <Ionicons name="locate" size={20} color={COLORS.mutedForeground} />
      </TouchableOpacity>
      {clientePin && (
        <TouchableOpacity style={s.comoLlegarBtn} onPress={comoLlegar} activeOpacity={0.85}>
          <Ionicons name="navigate" size={18} color="#fff" />
          <Text style={s.comoLlegarTxt}>Cómo llegar</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  centrarBtn: {
    position: 'absolute', left: 16, bottom: 24, width: 44, height: 44, borderRadius: 22,
    backgroundColor: COLORS.card, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 6, elevation: 5,
  },
  comoLlegarBtn: {
    position: 'absolute', right: 16, bottom: 24, height: 44, borderRadius: 22,
    paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: COLORS.primary,
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, elevation: 5,
  },
  comoLlegarTxt: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
