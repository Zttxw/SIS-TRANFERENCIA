import {
  Archive,
  HardDrive,
  ClipboardList,
  FileCheck2,
  FolderTree,
  Package,
  PackageOpen,
  Users,
  type LucideIcon,
} from 'lucide-react'

import { estaEnFirma, fueRemitida, type DependenciaSemaforoItem, type EstadoEntrega } from '@/types/transferencia'
import type { TipoDocumentoFirma } from '@/features/firmaperu/firmaperu.types'
import type { ClaveAnexoObservable } from '@/types/observaciones'
import type { TonoCarpeta } from './CarpetaSvg'

/** ¿El CC ya remitió su entrega? */
export function estaRemitida(estado: EstadoEntrega): boolean {
  return fueRemitida(estado)
}

/**
 * Tono de la carpeta: verde = remitida, ámbar = en revisión y firma con el
 * coordinador (o acta suscrita), gris = aún en preparación.
 */
export function tonoDeCarpeta(estado: EstadoEntrega): TonoCarpeta {
  if (fueRemitida(estado)) return 'verde'
  return estado === 'en_revision' || estaEnFirma(estado) ? 'ambar' : 'gris'
}

/** Estado visual de un "archivo" de anexo dentro de la carpeta de una dependencia. */
export type EstadoAnexo = 'listo' | 'parcial' | 'pendiente' | 'informativo'

export interface AnexoArchivo {
  codigo: string
  nombre: string
  icono: LucideIcon
  /** Tipo para previsualizar/descargar el PDF oficial vía módulo de firma. */
  tipoFirma: TipoDocumentoFirma
  /** Clave para registrar observaciones del coordinador ETTE sobre este anexo. */
  claveObservacion?: ClaveAnexoObservable
  estado: EstadoAnexo
  detalle: string
}

/**
 * Deriva la lista de los 7 anexos (como "archivos") de una dependencia a partir
 * de la fila del tablero operativo. El tablero expone patrimonio, observaciones
 * y estado de entrega; el resto se rotula por el estado global de la entrega
 * (la ficha detallada vive en el portal de cada dependencia). El objetivo aquí
 * es la navegación tipo explorador, no la captura.
 */
export function anexosDeLaDependencia(dep: DependenciaSemaforoItem): AnexoArchivo[] {
  const presentada = dep.estado_entrega !== 'borrador'
  const remitida = fueRemitida(dep.estado_entrega)
  const pctPat = dep.patrimonio_porcentaje ?? 0
  const estadoRemision: EstadoAnexo = remitida ? 'listo' : presentada ? 'parcial' : 'pendiente'

  return [
    {
      codigo: 'Anexo 01',
      nombre: 'Estructura Orgánica',
      icono: FolderTree,
      tipoFirma: 'anexo01',
      estado: 'informativo',
      detalle: `Nivel ${dep.nivel} · Centro de costo`,
    },
    {
      codigo: 'Anexo 02',
      nombre: 'Informe de Gestión',
      icono: ClipboardList,
      tipoFirma: 'anexo02',
      claveObservacion: 'gestion',
      estado: estadoRemision,
      detalle: 'Memoria, funciones, logros y dificultades',
    },
    {
      codigo: 'Anexo 03-A',
      nombre: 'Acervo Documentario Físico',
      icono: Archive,
      tipoFirma: 'anexo03a',
      claveObservacion: 'acervo_fisico',
      estado: estadoRemision,
      detalle: 'Archivadores, paquetes y cajas bajo custodia',
    },
    {
      codigo: 'Anexo 03-B',
      nombre: 'Acervo Documentario Digital',
      icono: HardDrive,
      tipoFirma: 'anexo03b',
      claveObservacion: 'acervo_digital',
      estado: estadoRemision,
      detalle: 'Documentos emitidos y recibidos en el SGD',
    },
    {
      codigo: 'Anexo 04',
      nombre: 'Bienes Patrimoniales',
      icono: Package,
      tipoFirma: 'anexo04',
      claveObservacion: 'patrimonio',
      estado:
        dep.patrimonio_total === 0
          ? 'informativo'
          : pctPat >= 100
            ? 'listo'
            : pctPat > 0
              ? 'parcial'
              : 'pendiente',
      detalle:
        dep.patrimonio_total > 0
          ? `${dep.patrimonio_confirmados}/${dep.patrimonio_total} verificados (${pctPat}%)`
          : 'Sin bienes SIGA asignados',
    },
    {
      codigo: 'Anexo 05',
      nombre: 'Personal a Cargo',
      icono: Users,
      tipoFirma: 'anexo05',
      claveObservacion: 'personal',
      estado: estadoRemision,
      detalle: 'Relación de servidores y régimen laboral',
    },
    {
      codigo: 'Anexo 06',
      nombre: 'Bienes No Patrimoniales',
      icono: PackageOpen,
      tipoFirma: 'anexo06',
      claveObservacion: 'nopatrimonial',
      estado: estadoRemision,
      detalle: 'Activos no catalogados en SIGA',
    },
    {
      codigo: 'Anexo 07',
      nombre: 'Acta de Transferencia',
      icono: FileCheck2,
      tipoFirma: 'anexo07',
      estado: remitida ? 'listo' : 'pendiente',
      detalle: remitida ? 'Acta firmada y remitida' : 'Lo firman el responsable y el coordinador ETTE',
    },
  ]
}

/** Metadatos de presentación por estado de anexo (chip + punto de color). */
export const ESTILO_ESTADO: Record<
  EstadoAnexo,
  { etiqueta: string; chip: string; punto: string }
> = {
  listo: {
    etiqueta: 'Listo',
    chip: 'bg-success-soft text-success-fg border-success-border',
    punto: 'bg-success',
  },
  parcial: {
    etiqueta: 'En proceso',
    chip: 'bg-info-soft text-info-fg border-info-border',
    punto: 'bg-info',
  },
  pendiente: {
    etiqueta: 'Pendiente',
    chip: 'bg-warning-soft text-warning-fg border-warning-border',
    punto: 'bg-warning',
  },
  informativo: {
    etiqueta: 'Informativo',
    chip: 'bg-muted text-muted-foreground border-border',
    punto: 'bg-muted-foreground/40',
  },
}
