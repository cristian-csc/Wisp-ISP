import { useState, useEffect } from 'react';
import { View, Text, TextInput, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Switch, Image, Linking, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  getAveria, getOnus, resolverAveria, getEvidenciasAveria, subirEvidenciaAveria,
  getEvidenciaImageSource, completarDatosInstalacion, Averia, Onu, Evidencia,
} from '@/services/api';
import { elegirFoto } from '@/services/fotos';
import { COLORS } from '@/theme/colors';
import { alerta } from '@/components/Aviso';
import { SelectorOnu } from '@/components/SelectorOnu';
import { CompletarFicha } from '@/components/CompletarFicha';
import { UbicacionPickerModal } from '@/components/UbicacionPickerModal';

function soloDigitos(s: string) { return s.replace(/\D/g, ''); }

/** Arma el enlace de WhatsApp. En Perú los celulares son de 9 dígitos; si no
 *  trae código de país se le antepone 51. */
function waLink(num: string) {
  const d = soloDigitos(num);
  const full = d.length === 9 ? `51${d}` : d;
  return `https://wa.me/${full}`;
}

/** "Cómo llegar": abre la navegación con voz y flechas hacia la casa del
 *  cliente, igual que en Órdenes. Son enlaces https, así que funcionan tenga o
 *  no la app instalada. La ruta la guía la app de mapas, no nosotros. */
function comoLlegar(lat: number, lng: number, nombre: string) {
  const google = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  const waze = `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
  const abrir = (url: string) =>
    Linking.openURL(url).catch(() => Alert.alert('No se pudo abrir', 'Instala Google Maps o Waze para usar la navegación.'));
  Alert.alert('Cómo llegar', `Navegar hasta la casa de ${nombre}`, [
    { text: 'Google Maps', onPress: () => abrir(google) },
    { text: 'Waze', onPress: () => abrir(waze) },
    { text: 'Cancelar', style: 'cancel' },
  ]);
}

export default function AveriaDetalleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [averia, setAveria] = useState<Averia | null>(null);
  const [onus, setOnus] = useState<Onu[]>([]);
  const [evidencias, setEvidencias] = useState<Evidencia[]>([]);
  const [evidenciaSrc, setEvidenciaSrc] = useState<Record<number, { uri: string; headers: Record<string, string> }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [diagnostico, setDiagnostico] = useState('');
  const [potencia, setPotencia] = useState('');
  const [cambiarOnu, setCambiarOnu] = useState(false);
  const [onuViejaId, setOnuViejaId] = useState<number | null>(null);
  const [onuNuevaId, setOnuNuevaId] = useState<number | null>(null);
  const [fotosSolucion, setFotosSolucion] = useState<string[]>([]);
  const [mapaAbierto, setMapaAbierto] = useState(false);
  const [guardandoUbic, setGuardandoUbic] = useState(false);

  /** Fija (o corrige) la ubicación de la casa del cliente. El técnico está
   *  parado en la puerta, así que es el momento de dejarla apuntada: desde acá
   *  mismo luego sale "Cómo llegar". El cliente migrado entró sin coordenadas
   *  y esta es la única vía que tiene el técnico para registrarlas. */
  async function guardarUbicacion(coords: { lat: number; lng: number }) {
    if (!averia?.cliente_id) return;
    setMapaAbierto(false);
    setGuardandoUbic(true);
    try {
      await completarDatosInstalacion(averia.cliente_id, { lat: coords.lat, lng: coords.lng });
      // Refresca la tarjeta en el acto: así aparece "Cómo llegar" sin recargar.
      setAveria((prev) =>
        prev && prev.cliente
          ? { ...prev, cliente: { ...prev.cliente, lat: coords.lat, lng: coords.lng } }
          : prev,
      );
      alerta('Ubicación guardada', 'Ya quedó marcada la casa en el mapa.');
    } catch (e: any) {
      alerta('No se pudo guardar', e?.message ?? 'Inténtalo de nuevo.');
    } finally {
      setGuardandoUbic(false);
    }
  }

  useEffect(() => {
    (async () => {
      try {
        const [a, o, ev] = await Promise.all([getAveria(Number(id)), getOnus(), getEvidenciasAveria(Number(id))]);
        setAveria(a);
        setOnus(o);
        setEvidencias(ev);
        const srcs = await Promise.all(ev.map((e) => getEvidenciaImageSource(e.id)));
        setEvidenciaSrc(Object.fromEntries(ev.map((e, i) => [e.id, srcs[i]])));
      } catch {
        alerta('Error', 'No se pudo cargar la avería');
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  async function tomarFotoSolucion() {
    const uri = await elegirFoto('Evidencia de la solución');
    if (uri) setFotosSolucion((prev) => [...prev, uri]);
  }

  function quitarFotoSolucion(uri: string) {
    setFotosSolucion((prev) => prev.filter((f) => f !== uri));
  }

  const onuInstaladaEnCliente = onus.filter(o => o.estado === 'instalado' && o.cliente_id === averia?.cliente_id);
  const onusDisponibles = onus.filter(o => o.estado === 'asignado_tecnico');

  async function confirmar() {
    if (!diagnostico.trim()) {
      alerta('Falta el diagnóstico', 'Describe lo que realmente se hizo para resolver la avería.');
      return;
    }
    setSaving(true);
    try {
      await resolverAveria(Number(id), {
        diagnostico_solucion: diagnostico.trim(),
        potencia_optica_dbm: potencia ? Number(potencia) : undefined,
        onu_reemplazada_id: cambiarOnu && onuViejaId ? onuViejaId : undefined,
        onu_nueva_id: cambiarOnu && onuNuevaId ? onuNuevaId : undefined,
      });
      for (const uri of fotosSolucion) {
        try {
          await subirEvidenciaAveria(Number(id), uri, 'Evidencia de la solución');
        } catch {
          // La avería ya quedó resuelta — si una foto falla no se pierde el registro.
        }
      }
      alerta('✓ Avería resuelta', '', [{ text: 'OK', onPress: () => router.replace('/(tecnico)/averias') }]);
    } catch (e: any) {
      alerta('Error', e.message ?? 'No se pudo resolver la avería');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <ActivityIndicator style={{ flex: 1, backgroundColor: COLORS.background }} color={COLORS.mutedForeground} size="large" />;
  if (!averia) return null;

  return (
    <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 60 }}>
      {/* Arriba del todo y no al final: si sale despues del boton de
          resolver, el tecnico ya cerro y se fue. El momento de pedirle el
          dato es cuando todavia esta en la casa. */}
      {averia.cliente_id != null && (
        <CompletarFicha clienteId={averia.cliente_id} />
      )}

      {averia.cliente && (() => {
        const tel = averia.cliente.telefono?.trim() || '';
        const telWhats = averia.cliente.telefono_whatsapp?.trim() || '';
        const paraLlamar = tel || telWhats;
        const paraWhatsapp = telWhats || tel;
        const lat = averia.cliente.lat;
        const lng = averia.cliente.lng;
        const tieneUbicacion = lat != null && lng != null;
        return (
          <View style={s.card}>
            <Text style={s.cardTitle}>CLIENTE</Text>
            <Text style={s.clienteNombre}>{averia.cliente.nombre}</Text>
            {paraLlamar ? (
              <Text style={s.clienteTel}>{paraLlamar}</Text>
            ) : (
              <Text style={s.sinTel}>
                Sin número registrado. Complétalo abajo en “Completar datos” cuando llegues.
              </Text>
            )}
            {(paraLlamar || paraWhatsapp) && (
              <View style={s.contactoRow}>
                {paraLlamar && (
                  <TouchableOpacity style={[s.contactoBtn, s.btnLlamar]} onPress={() => Linking.openURL(`tel:${paraLlamar}`)}>
                    <Ionicons name="call-outline" size={16} color={COLORS.white} />
                    <Text style={s.contactoBtnText}>Llamar</Text>
                  </TouchableOpacity>
                )}
                {paraWhatsapp && (
                  <TouchableOpacity style={[s.contactoBtn, s.btnWhatsapp]} onPress={() => Linking.openURL(waLink(paraWhatsapp))}>
                    <Ionicons name="logo-whatsapp" size={16} color={COLORS.white} />
                    <Text style={s.contactoBtnText}>WhatsApp</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {tieneUbicacion ? (
              <>
                <TouchableOpacity style={[s.contactoBtnFull, s.btnMapa]} onPress={() => comoLlegar(lat!, lng!, averia.cliente!.nombre)}>
                  <Ionicons name="navigate" size={16} color={COLORS.white} />
                  <Text style={s.contactoBtnText}>Cómo llegar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.ubicarLink} onPress={() => setMapaAbierto(true)} disabled={guardandoUbic}>
                  <Ionicons name="pencil-outline" size={13} color={COLORS.mutedForeground} />
                  <Text style={s.ubicarLinkText}>Corregir ubicación</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={s.sinUbic}>
                  Sin ubicación en el mapa. Márcala ahora que estás en la casa.
                </Text>
                <TouchableOpacity
                  style={[s.contactoBtnFull, s.btnMapa, guardandoUbic && { opacity: 0.6 }]}
                  onPress={() => setMapaAbierto(true)}
                  disabled={guardandoUbic}
                >
                  {guardandoUbic ? <ActivityIndicator color={COLORS.white} /> : (
                    <>
                      <Ionicons name="location-outline" size={16} color={COLORS.white} />
                      <Text style={s.contactoBtnText}>Ubicar la casa en el mapa</Text>
                    </>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        );
      })()}

      <View style={s.card}>
        <Text style={s.cardTitle}>MOTIVO REPORTADO</Text>
        <Text style={s.motivo}>{averia.motivo_reportado}</Text>
      </View>

      {averia.estado === 'resuelta' ? (
        <View style={s.card}>
          <Text style={s.cardTitle}>SOLUCIÓN</Text>
          <Text style={s.motivo}>{averia.diagnostico_solucion}</Text>
          {evidencias.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
              {evidencias.map((ev) => evidenciaSrc[ev.id] && (
                <Image key={ev.id} source={evidenciaSrc[ev.id]} style={s.evidenciaThumb} />
              ))}
            </ScrollView>
          )}
        </View>
      ) : (
        <>
          <Text style={s.sectionTitle}>DIAGNÓSTICO Y SOLUCIÓN</Text>
          <TextInput
            style={[s.input, s.textArea]}
            value={diagnostico}
            onChangeText={setDiagnostico}
            placeholder="¿Qué causó la avería y qué se hizo para resolverla? (puede ser distinto de lo reportado)"
            placeholderTextColor={COLORS.placeholder}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
          />

          <Text style={s.label}>Potencia óptica (dBm)</Text>
          <TextInput
            style={s.input}
            value={potencia}
            onChangeText={setPotencia}
            placeholder="-18.5"
            keyboardType="numbers-and-punctuation"
            placeholderTextColor={COLORS.placeholder}
          />

          <View style={s.switchRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="swap-horizontal-outline" size={18} color={COLORS.dark} />
              <Text style={s.switchLabel}>Se cambió la ONU</Text>
            </View>
            <Switch
              value={cambiarOnu}
              onValueChange={setCambiarOnu}
              trackColor={{ true: COLORS.success, false: COLORS.border }}
              thumbColor={COLORS.white}
            />
          </View>

          {cambiarOnu && (
            <>
              <Text style={s.label}>ONU retirada (dañada)</Text>
              <SelectorOnu
                onus={onuInstaladaEnCliente}
                valor={onuViejaId}
                onChange={setOnuViejaId}
                placeholder="Elegir el equipo que se retira"
                vacio={'Este cliente no tiene ningún equipo registrado. Si es del ' +
                       'sistema anterior, regístralo arriba en “Completar datos”.'}
              />

              <Text style={s.label}>ONU nueva (de tu inventario)</Text>
              <SelectorOnu
                onus={onusDisponibles}
                valor={onuNuevaId}
                onChange={setOnuNuevaId}
                placeholder="Elegir el equipo que se instala"
                vacio="No tienes equipos disponibles. Escanea el que traes desde Órdenes → Escanear."
              />
            </>
          )}

          <Text style={s.label}>EVIDENCIA DE LA SOLUCIÓN</Text>
          <View style={s.fotosRow}>
            {fotosSolucion.map((uri) => (
              <View key={uri} style={s.fotoWrap}>
                <Image source={{ uri }} style={s.foto} />
                <TouchableOpacity style={s.fotoQuitar} onPress={() => quitarFotoSolucion(uri)}>
                  <Ionicons name="close" size={13} color="#fff" />
                </TouchableOpacity>
              </View>
            ))}
            <TouchableOpacity style={s.fotoAgregar} onPress={tomarFotoSolucion}>
              <Ionicons name="camera-outline" size={22} color={COLORS.mutedForeground} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={[s.confirmarBtn, saving && { opacity: 0.7 }]} onPress={confirmar} disabled={saving}>
            {saving ? <ActivityIndicator color={COLORS.white} /> : (
              <>
                <Ionicons name="checkmark-circle-outline" size={19} color={COLORS.white} />
                <Text style={s.confirmarText}>Resolver avería</Text>
              </>
            )}
          </TouchableOpacity>
        </>
      )}

      <UbicacionPickerModal
        visible={mapaAbierto}
        coordsIniciales={
          averia.cliente && averia.cliente.lat != null && averia.cliente.lng != null
            ? { lat: averia.cliente.lat, lng: averia.cliente.lng }
            : null
        }
        onCancel={() => setMapaAbierto(false)}
        onConfirm={guardarUbicacion}
      />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  card: { backgroundColor: COLORS.card, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, marginBottom: 14 },
  cardTitle: { fontSize: 10, fontWeight: '700', color: COLORS.mutedForeground, letterSpacing: 2, marginBottom: 8 },
  motivo: { fontSize: 14, color: COLORS.dark, lineHeight: 20 },
  clienteNombre: { fontSize: 16, fontWeight: '800', color: COLORS.dark, marginBottom: 2 },
  clienteTel: { fontSize: 14, color: COLORS.mutedForeground, marginBottom: 10 },
  sinTel: { fontSize: 13, color: COLORS.warning, marginBottom: 4, lineHeight: 18 },
  contactoRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  contactoBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 10, paddingVertical: 10 },
  contactoBtnFull: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 10, paddingVertical: 10, marginTop: 10 },
  btnLlamar: { backgroundColor: COLORS.dark },
  btnWhatsapp: { backgroundColor: COLORS.success },
  btnMapa: { backgroundColor: COLORS.primary },
  contactoBtnText: { color: COLORS.white, fontWeight: '800', fontSize: 13 },
  sinUbic: { fontSize: 12, color: COLORS.mutedForeground, marginTop: 10, lineHeight: 17 },
  ubicarLink: { flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  ubicarLinkText: { fontSize: 12, fontWeight: '700', color: COLORS.mutedForeground },
  sectionTitle: { fontSize: 11, fontWeight: '800', color: COLORS.dark, letterSpacing: 1.5, marginBottom: 10 },
  input: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14, color: COLORS.dark, marginBottom: 14 },
  textArea: { minHeight: 90, paddingTop: 12 },
  label: { fontSize: 13, fontWeight: '600', color: COLORS.mutedForeground, marginBottom: 6 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  switchLabel: { fontSize: 14, fontWeight: '600', color: COLORS.dark },
  chip: { borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginRight: 10, backgroundColor: COLORS.card },
  chipActive: { borderColor: COLORS.dark, backgroundColor: COLORS.muted },
  chipText: { fontSize: 13, fontWeight: '600', color: COLORS.mutedForeground },
  chipTextActive: { color: COLORS.dark, fontWeight: '700' },
  emptyText: { fontSize: 12, color: COLORS.mutedForeground, paddingVertical: 10 },
  confirmarBtn: { flexDirection: 'row', gap: 8, backgroundColor: COLORS.dark, borderRadius: 12, paddingVertical: 15, alignItems: 'center', justifyContent: 'center' },
  confirmarText: { color: COLORS.white, fontWeight: '900', fontSize: 15 },
  fotosRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 },
  fotoWrap: { position: 'relative' },
  foto: { width: 72, height: 72, borderRadius: 10, backgroundColor: COLORS.muted },
  fotoQuitar: { position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: COLORS.error, alignItems: 'center', justifyContent: 'center' },
  fotoAgregar: { width: 72, height: 72, borderRadius: 10, borderWidth: 1.5, borderColor: COLORS.border, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.card },
  evidenciaThumb: { width: 90, height: 90, borderRadius: 10, marginRight: 10, backgroundColor: COLORS.muted },
});
