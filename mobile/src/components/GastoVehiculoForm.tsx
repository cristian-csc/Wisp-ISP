import { useEffect, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  getUnidades, registrarGastoVehiculo,
  type UnidadMovil, type TipoGastoVehiculo,
} from '@/services/api';
import { elegirFoto } from '@/services/fotos';
import { alerta } from '@/components/Aviso';
import { COLORS } from '@/theme/colors';
import { UI } from '@/components/Pantalla';

const TIPOS: { valor: TipoGastoVehiculo; etiqueta: string; icono: keyof typeof Ionicons.glyphMap }[] = [
  { valor: 'aceite', etiqueta: 'Cambio de aceite', icono: 'water-outline' },
  { valor: 'taller', etiqueta: 'Taller mecánico', icono: 'construct-outline' },
  { valor: 'llantas', etiqueta: 'Llantas / parchado', icono: 'ellipse-outline' },
  { valor: 'repuestos', etiqueta: 'Repuestos', icono: 'cog-outline' },
  { valor: 'otro', etiqueta: 'Otro', icono: 'pricetag-outline' },
];

/** Formulario para registrar un gasto de la unidad que NO es combustible
 *  (aceite, taller, llantas, repuestos, otro). La foto de la boleta es
 *  opcional: a veces el llantero o un repuesto no da comprobante. */
export function GastoVehiculoForm() {
  const router = useRouter();
  const [unidades, setUnidades] = useState<UnidadMovil[]>([]);
  const [cargando, setCargando] = useState(true);

  const [unidadId, setUnidadId] = useState<number | null>(null);
  const [tipo, setTipo] = useState<TipoGastoVehiculo>('aceite');
  const [monto, setMonto] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [foto, setFoto] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    getUnidades()
      .then((u) => {
        setUnidades(u);
        if (u.length === 1) setUnidadId(u[0].id);
      })
      .catch(() => alerta('Error', 'No se pudieron cargar las unidades.'))
      .finally(() => setCargando(false));
  }, []);

  async function tomarFoto() {
    const uri = await elegirFoto('Foto de la boleta');
    if (uri) setFoto(uri);
  }

  async function enviar() {
    const valor = parseFloat(monto.replace(',', '.'));
    if (!unidadId) return alerta('Falta la unidad', 'Elige el vehículo.');
    if (!valor || valor <= 0) return alerta('Monto inválido', 'Escribe cuánto se pagó.');

    setEnviando(true);
    try {
      await registrarGastoVehiculo({
        unidadId,
        tipo,
        monto: valor,
        descripcion: descripcion.trim() || undefined,
        fotoUri: foto,
      });
      alerta('Listo', 'El gasto quedó registrado.', [
        { text: 'Aceptar', onPress: () => router.back() },
      ]);
    } catch (e: any) {
      alerta('No se pudo registrar', e.message ?? 'Intenta de nuevo.');
    } finally {
      setEnviando(false);
    }
  }

  if (cargando) {
    return <ActivityIndicator style={UI.pantalla} color={COLORS.dark} size="large" />;
  }

  if (unidades.length === 0) {
    return (
      <View style={[UI.pantalla, s.vacio]}>
        <Ionicons name="bus-outline" size={46} color={COLORS.placeholder} />
        <Text style={s.vacioTitulo}>No hay unidades registradas</Text>
        <Text style={s.vacioTexto}>
          Pídele al administrador que registre el vehículo en el sistema para poder registrar gastos.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView style={UI.pantalla} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      {/* Unidad */}
      <Text style={UI.etiqueta}>¿QUÉ UNIDAD?</Text>
      <View style={s.unidades}>
        {unidades.map((u) => {
          const activa = unidadId === u.id;
          return (
            <TouchableOpacity
              key={u.id}
              style={[s.unidad, activa && s.unidadActiva]}
              onPress={() => setUnidadId(u.id)}
              activeOpacity={0.8}
            >
              <Ionicons
                name={activa ? 'checkmark-circle' : 'bus-outline'}
                size={20}
                color={activa ? COLORS.brand : COLORS.mutedForeground}
              />
              <View style={{ flex: 1 }}>
                <Text style={[s.unidadPlaca, activa && { color: COLORS.dark }]}>{u.placa}</Text>
                {(u.marca || u.modelo) && (
                  <Text style={s.unidadMarca}>{[u.marca, u.modelo].filter(Boolean).join(' · ')}</Text>
                )}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Tipo de gasto */}
      <Text style={[UI.etiqueta, { marginTop: 18 }]}>TIPO DE GASTO</Text>
      <View style={s.tipos}>
        {TIPOS.map((t) => {
          const activo = tipo === t.valor;
          return (
            <TouchableOpacity
              key={t.valor}
              style={[s.tipo, activo && s.tipoActivo]}
              onPress={() => setTipo(t.valor)}
              activeOpacity={0.8}
            >
              <Ionicons name={t.icono} size={18} color={activo ? COLORS.brand : COLORS.mutedForeground} />
              <Text style={[s.tipoTexto, activo && { color: COLORS.dark }]}>{t.etiqueta}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Monto */}
      <Text style={[UI.etiqueta, { marginTop: 18 }]}>MONTO PAGADO (S/)</Text>
      <TextInput
        style={UI.campo}
        value={monto}
        onChangeText={setMonto}
        placeholder="Ej. 80.00"
        placeholderTextColor={COLORS.placeholder}
        keyboardType="decimal-pad"
        maxLength={9}
      />

      {/* Descripción */}
      <Text style={[UI.etiqueta, { marginTop: 18 }]}>DESCRIPCIÓN (OPCIONAL)</Text>
      <TextInput
        style={[UI.campo, { minHeight: 70, textAlignVertical: 'top' }]}
        value={descripcion}
        onChangeText={(t) => setDescripcion(t.slice(0, 500))}
        placeholder="Qué se hizo o qué se compró"
        placeholderTextColor={COLORS.placeholder}
        multiline
      />

      {/* Foto opcional */}
      <Text style={[UI.etiqueta, { marginTop: 18 }]}>FOTO DE LA BOLETA (OPCIONAL)</Text>
      <TouchableOpacity style={s.foto} onPress={tomarFoto} activeOpacity={0.85}>
        {foto ? (
          <>
            <Image source={{ uri: foto }} style={s.fotoImg} />
            <View style={s.fotoHecha}>
              <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />
              <Text style={s.fotoHechaText}>Tomada · tocar para cambiar</Text>
            </View>
          </>
        ) : (
          <View style={s.fotoVacia}>
            <Ionicons name="camera-outline" size={26} color={COLORS.mutedForeground} />
            <Text style={s.fotoEtiqueta}>Agregar foto (si hay boleta)</Text>
          </View>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        style={[UI.botonMarca, { marginTop: 24 }, enviando && { opacity: 0.6 }]}
        onPress={enviar}
        disabled={enviando}
        activeOpacity={0.85}
      >
        {enviando ? (
          <ActivityIndicator color={COLORS.brandForeground} />
        ) : (
          <>
            <Ionicons name="save-outline" size={18} color={COLORS.brandForeground} />
            <Text style={UI.botonMarcaTexto}>Registrar gasto</Text>
          </>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  vacio: { alignItems: 'center', justifyContent: 'center', padding: 32 },
  vacioTitulo: { color: COLORS.dark, marginTop: 14, fontSize: 16, fontWeight: '800' },
  vacioTexto: { color: COLORS.mutedForeground, marginTop: 6, fontSize: 13.5, textAlign: 'center', lineHeight: 19 },

  unidades: { gap: 9 },
  unidad: {
    flexDirection: 'row', alignItems: 'center', gap: 11,
    backgroundColor: COLORS.card, borderRadius: 14, padding: 14,
    borderWidth: 1.5, borderColor: COLORS.border,
  },
  unidadActiva: { borderColor: COLORS.brand, backgroundColor: COLORS.lightbrand },
  unidadPlaca: { fontSize: 16, fontWeight: '800', color: COLORS.mutedForeground, letterSpacing: 0.5 },
  unidadMarca: { fontSize: 12.5, color: COLORS.mutedForeground, marginTop: 1 },

  tipos: { gap: 9 },
  tipo: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: COLORS.card, borderRadius: 14, padding: 13,
    borderWidth: 1.5, borderColor: COLORS.border,
  },
  tipoActivo: { borderColor: COLORS.brand, backgroundColor: COLORS.lightbrand },
  tipoTexto: { fontSize: 14.5, fontWeight: '700', color: COLORS.mutedForeground },

  foto: {
    height: 148, borderRadius: 14, overflow: 'hidden',
    borderWidth: 1.5, borderColor: COLORS.border, backgroundColor: COLORS.card,
  },
  fotoVacia: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  fotoEtiqueta: { fontSize: 13, fontWeight: '700', color: COLORS.mutedForeground },
  fotoImg: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  fotoHecha: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    backgroundColor: 'rgba(0,0,0,0.55)', paddingVertical: 6,
  },
  fotoHechaText: { color: COLORS.white, fontSize: 11, fontWeight: '700' },
});
