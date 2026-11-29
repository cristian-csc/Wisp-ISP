"""Cortesía del mes de instalación y calendario de pagos.

Regla acordada con el dueño: el mes en que se activa el servicio es cortesía
—solo se regalan los días sueltos hasta el primer día de pago—, y el PRIMER
mes que el cliente paga es el siguiente. Antes, a quien se activaba del 26 en
adelante se le regalaba además el mes siguiente completo (vencía el 1 del mes
subsiguiente); eso dejaba el pago etiquetado un mes más adelante y el mes de
instalación saliendo "pendiente" en el calendario del perfil, aunque nunca se
le iba a cobrar.
"""
from datetime import date

from app import models
from app.facturacion import primer_vencimiento
from tests.conftest import crear_cliente, crear_plan, crear_zona


class TestPrimerVencimiento:
    """La función pura: a quién le toca pagar y cuándo, el primer mes."""

    def test_fin_de_mes_paga_el_mes_siguiente_no_el_subsiguiente(self):
        # Instalado el 29 de noviembre: se regalan los días sueltos de
        # noviembre y DICIEMBRE es el primer mes que paga (vence el 1/12).
        assert primer_vencimiento(date(2026, 11, 29)) == date(2026, 12, 1)
        assert primer_vencimiento(date(2026, 11, 28)) == date(2026, 12, 1)

    def test_fin_de_mes_cruzando_el_ano(self):
        # Instalado el 29 de diciembre: primer mes = enero del año siguiente.
        assert primer_vencimiento(date(2026, 12, 29)) == date(2027, 1, 1)

    def test_dentro_del_ciclo_no_cambia(self):
        # Día <= 25: paga su mismo día, un mes después. Sin cambios.
        assert primer_vencimiento(date(2026, 11, 10)) == date(2026, 12, 10)
        assert primer_vencimiento(date(2026, 1, 25)) == date(2026, 2, 25)

    def test_dia_31_recorta_en_febrero(self):
        # Día 31 pasa a pagar el 1 (26+). Primer mes = febrero.
        assert primer_vencimiento(date(2026, 1, 31)) == date(2026, 2, 1)


class TestCalendarioPagos:
    """El calendario del perfil, servido por /api/clientes/{id}/calendario-pagos."""

    def _cliente_fin_de_mes(self, db, activacion: date):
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

    def test_mes_de_instalacion_es_cortesia_no_pendiente(self, db, client_clientes):
        # Instalado a fin de mes en un año pasado: todo es pasado, sin ruido de
        # "futuro". Noviembre debe salir cortesía (no_aplica), no "pendiente".
        cliente = self._cliente_fin_de_mes(db, date(2020, 11, 29))
        self._pagar(db, cliente, "2020-12")

        r = client_clientes.get(f"/api/clientes/{cliente.id}/calendario-pagos?anio=2020")
        assert r.status_code == 200, r.text
        estados = {x["mes"]: x["estado"] for x in r.json()}

        assert estados["2020-11"] == "no_aplica", "el mes de instalación debe ser cortesía"
        assert estados["2020-12"] == "pagado", "diciembre es el primer mes pagado"
        assert estados["2020-10"] == "no_aplica"

    def test_pago_adelantado_a_futuro_se_ve_pagado(self, db, client_clientes):
        # Un mes pagado por adelantado, aunque caiga en el futuro, se muestra
        # "pagado" y no "futuro": el chequeo de futuro va después del de pago.
        anio_futuro = date.today().year + 1
        cliente = self._cliente_fin_de_mes(db, date(2020, 1, 10))
        self._pagar(db, cliente, f"{anio_futuro}-06")

        r = client_clientes.get(f"/api/clientes/{cliente.id}/calendario-pagos?anio={anio_futuro}")
        assert r.status_code == 200, r.text
        estados = {x["mes"]: x["estado"] for x in r.json()}

        assert estados[f"{anio_futuro}-06"] == "pagado", "el adelanto no debe esconderse como 'futuro'"
        assert estados[f"{anio_futuro}-07"] == "futuro", "un mes futuro sin pagar sí es 'futuro'"
