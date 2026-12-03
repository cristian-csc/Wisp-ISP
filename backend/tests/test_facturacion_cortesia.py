"""Cortesía de los días sueltos y calendario de pagos.

Regla acordada con el dueño: el cliente paga por adelantado y el mes en que se
instala SÍ se cobra. La única cortesía son los días sueltos de fin de mes: a
quien se activa del 26 en adelante el día de pago pasa al 1 del mes siguiente
(para que el corte —vencimiento + días de gracia— no caiga en un 29/30/31 que
algunos meses no tienen) y se le regalan solo esos días (27 al 31 según el
mes), NUNCA un mes entero. A quien se instala del 1 al 25, su propio mes de
instalación es el primer mes que paga, con día de pago igual al de instalación.
"""
from datetime import date

from app import models
from app.facturacion import primer_vencimiento
from tests.conftest import crear_cliente, crear_plan, crear_zona


class TestPrimerVencimiento:
    """La función pura: a quién le toca pagar y cuándo, el primer mes."""

    def test_fin_de_mes_paga_el_mes_siguiente(self):
        # Instalado el 29 (o 28) de noviembre: del 26 en adelante, se regalan
        # los días sueltos de noviembre y DICIEMBRE es el primer mes que paga
        # (vence el 1/12).
        assert primer_vencimiento(date(2026, 11, 29)) == date(2026, 12, 1)
        assert primer_vencimiento(date(2026, 11, 28)) == date(2026, 12, 1)

    def test_fin_de_mes_cruzando_el_ano(self):
        # Instalado el 29 de diciembre: primer mes = enero del año siguiente.
        assert primer_vencimiento(date(2026, 12, 29)) == date(2027, 1, 1)

    def test_dentro_del_ciclo_paga_su_propio_mes(self):
        # Día <= 25: el mes de instalación YA se cobra, con día de pago igual al
        # día de instalación. No se regala ningún mes.
        assert primer_vencimiento(date(2026, 11, 10)) == date(2026, 11, 10)
        assert primer_vencimiento(date(2026, 1, 25)) == date(2026, 1, 25)

    def test_dia_31_recorta_en_febrero(self):
        # Día 31 pasa a pagar el 1 (26+). Primer mes = febrero.
        assert primer_vencimiento(date(2026, 1, 31)) == date(2026, 2, 1)


class TestCalendarioPagos:
    """El calendario del perfil, servido por /api/clientes/{id}/calendario-pagos."""

    def _cliente_activado(self, db, activacion: date):
        zona, plan = crear_zona(db), crear_plan(db)
        cliente = crear_cliente(
            db, zona, plan,
            fecha_instalacion=activacion,
            fecha_vencimiento=primer_vencimiento(activacion),
        )
        cliente.fecha_ultima_activacion = activacion
        db.commit()
        db.refresh(cliente)
        return cliente

    def _pagar(self, db, cliente, mes: str):
        db.add(models.Pago(
            cliente_id=cliente.id, monto=39.0, mes_pagado=mes,
            fecha_pago=date.today(), estado=models.EstadoPago.pagado,
        ))
        db.commit()

    def test_fin_de_mes_los_dias_sueltos_son_cortesia(self, db, client_clientes):
        # Instalado a fin de mes (día >= 26) en un año pasado: todo es pasado,
        # sin ruido de "futuro". Noviembre debe salir cortesía (no_aplica),
        # porque solo se regalaron sus días sueltos; diciembre es el primero
        # que se paga.
        cliente = self._cliente_activado(db, date(2020, 11, 29))
        self._pagar(db, cliente, "2020-12")

        r = client_clientes.get(f"/api/clientes/{cliente.id}/calendario-pagos?anio=2020")
        assert r.status_code == 200, r.text
        estados = {x["mes"]: x["estado"] for x in r.json()}

        assert estados["2020-11"] == "no_aplica", "fin de mes: los días sueltos son cortesía"
        assert estados["2020-12"] == "pagado", "diciembre es el primer mes pagado"
        assert estados["2020-10"] == "no_aplica"

    def test_mes_de_instalacion_dentro_del_ciclo_se_cobra(self, db, client_clientes):
        # Instalado el 10 de noviembre (día <= 25): NOVIEMBRE sí se cobra, no es
        # cortesía. Se paga y debe salir "pagado"; octubre (antes de instalar)
        # queda fuera (no_aplica).
        cliente = self._cliente_activado(db, date(2020, 11, 10))
        self._pagar(db, cliente, "2020-11")

        r = client_clientes.get(f"/api/clientes/{cliente.id}/calendario-pagos?anio=2020")
        assert r.status_code == 200, r.text
        estados = {x["mes"]: x["estado"] for x in r.json()}

        assert estados["2020-11"] == "pagado", "el mes de instalación (día<=25) se cobra"
        assert estados["2020-10"] == "no_aplica", "lo anterior a la instalación no aplica"
        assert estados["2020-12"] == "vencido", "diciembre quedó sin pagar y ya pasó"

    def test_pago_adelantado_a_futuro_se_ve_pagado(self, db, client_clientes):
        # Un mes pagado por adelantado, aunque caiga en el futuro, se muestra
        # "pagado" y no "futuro": el chequeo de futuro va después del de pago.
        anio_futuro = date.today().year + 1
        cliente = self._cliente_activado(db, date(2020, 1, 10))
        self._pagar(db, cliente, f"{anio_futuro}-06")

        r = client_clientes.get(f"/api/clientes/{cliente.id}/calendario-pagos?anio={anio_futuro}")
        assert r.status_code == 200, r.text
        estados = {x["mes"]: x["estado"] for x in r.json()}

        assert estados[f"{anio_futuro}-06"] == "pagado", "el adelanto no debe esconderse como 'futuro'"
        assert estados[f"{anio_futuro}-07"] == "futuro", "un mes futuro sin pagar sí es 'futuro'"
