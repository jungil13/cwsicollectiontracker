import ExcelJS from 'exceljs'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { CustomerCollection, SystemSettings } from '@/types/financial'
import { formatCurrency, formatDateTime } from '@/utils/formatters'

export interface ExportColumn {
  header: string
  key: string
  width?: number
  align?: 'left' | 'right' | 'center'
}

export async function exportToExcel(params: {
  fileName: string
  companyName: string
  reportTitle: string
  reportingPeriod: string
  columns: ExportColumn[]
  rows: Record<string, string | number>[]
  totalsRow?: Record<string, string | number>
}) {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = params.companyName
  workbook.created = new Date()

  const sheet = workbook.addWorksheet('Report')

  // Header block
  sheet.addRow([params.companyName])
  sheet.getRow(1).font = { bold: true, size: 14, color: { argb: 'FF0F172A' } }
  sheet.addRow([params.reportTitle])
  sheet.getRow(2).font = { bold: true, size: 11, color: { argb: 'FF334155' } }
  sheet.addRow([`Reporting Period: ${params.reportingPeriod}`])
  sheet.addRow([`Generated: ${new Date().toLocaleString('en-PH')}`])
  sheet.addRow([])

  const headerRowIndex = 6
  const headerValues = params.columns.map((c) => c.header)
  const headerRow = sheet.addRow(headerValues)
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2744' } }
    cell.alignment = { vertical: 'middle', horizontal: 'left' }
  })

  params.columns.forEach((col, idx) => {
    sheet.getColumn(idx + 1).width = col.width ?? 20
  })

  for (const row of params.rows) {
    const added = sheet.addRow(params.columns.map((c) => row[c.key] ?? ''))
    params.columns.forEach((col, idx) => {
      if (col.align === 'right') {
        added.getCell(idx + 1).alignment = { horizontal: 'right' }
      }
    })
  }

  if (params.totalsRow) {
    const totalAdded = sheet.addRow(params.columns.map((c) => params.totalsRow![c.key] ?? ''))
    totalAdded.eachCell((cell) => {
      cell.font = { bold: true }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }
    })
  }

  // Ensure header row has autoFilter
  sheet.autoFilter = {
    from: { row: headerRowIndex, column: 1 },
    to: { row: headerRowIndex, column: params.columns.length },
  }

  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  triggerDownload(blob, `${params.fileName}.xlsx`)
}

export function exportToPdf(params: {
  fileName: string
  companyName: string
  reportTitle: string
  reportingPeriod: string
  columns: ExportColumn[]
  rows: Record<string, string | number>[]
  totalsRow?: Record<string, string | number>
  orientation?: 'portrait' | 'landscape'
}) {
  const doc = new jsPDF({
    orientation: params.orientation ?? 'landscape',
    unit: 'pt',
    format: 'a4',
  })

  doc.setFontSize(14)
  doc.setTextColor(15, 39, 68)
  doc.text(params.companyName, 40, 40)

  doc.setFontSize(11)
  doc.setTextColor(51, 65, 85)
  doc.text(params.reportTitle, 40, 58)

  doc.setFontSize(9)
  doc.setTextColor(100, 116, 139)
  doc.text(`Reporting Period: ${params.reportingPeriod}   |   Generated: ${new Date().toLocaleString('en-PH')}`, 40, 74)

  const body = params.rows.map((r) => params.columns.map((c) => String(r[c.key] ?? '')))
  if (params.totalsRow) {
    body.push(params.columns.map((c) => String(params.totalsRow![c.key] ?? '')))
  }

  autoTable(doc, {
    startY: 90,
    head: [params.columns.map((c) => c.header)],
    body,
    styles: { fontSize: 8, cellPadding: 5 },
    headStyles: { fillColor: [15, 39, 68], textColor: 255, fontStyle: 'bold' },
    didParseCell(data) {
      if (params.totalsRow && data.section === 'body' && data.row.index === body.length - 1) {
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.fillColor = [241, 245, 249]
      }
      const col = params.columns[data.column.index]
      if (col?.align === 'right') {
        data.cell.styles.halign = 'right'
      }
    },
  })

  doc.save(`${params.fileName}.pdf`)
}

export function exportReceiptPdf(collection: CustomerCollection, settings: SystemSettings) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a5' })

  doc.setFontSize(14)
  doc.setTextColor(15, 39, 68)
  doc.text(settings.company_name, 36, 40)

  doc.setFontSize(9)
  doc.setTextColor(71, 85, 105)
  doc.text(settings.company_address, 36, 56)
  doc.text(`Tel: ${settings.company_phone}  |  TIN: ${settings.company_tin}`, 36, 70)

  doc.setDrawColor(203, 213, 225)
  doc.line(36, 84, 384, 84)

  doc.setFontSize(12)
  doc.setTextColor(15, 23, 42)
  doc.text('OFFICIAL COLLECTION RECEIPT', 36, 106)

  doc.setFontSize(10)
  const rows: [string, string][] = [
    ['Receipt Number:', collection.receipt_number],
    ['Status:', collection.status.toUpperCase()],
    ['Payment Date/Time:', formatDateTime(collection.payment_datetime)],
    ['Account Number:', collection.customer_account_number],
    ['Customer Name:', collection.customer_name],
    ['Billing Period:', collection.billing_period],
    ['Payment Type:', collection.payment_type],
    ['Payment Method:', collection.payment_method],
    ['Amount Received:', formatCurrency(collection.amount)],
    ['Cashier:', collection.cashier_name],
    ['Remarks:', collection.remarks || '—'],
  ]

  autoTable(doc, {
    startY: 120,
    body: rows,
    theme: 'plain',
    styles: { fontSize: 9.5, cellPadding: 4 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 130, textColor: [71, 85, 105] },
      1: { textColor: [15, 23, 42] },
    },
  })

  doc.save(`Receipt-${collection.receipt_number}.pdf`)
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
