import { toISODate } from '../../utils/date.js'

export const EXPENSE_CATEGORIES = [
  'Travel',
  'Meals & Food',
  'Accommodation',
  'Fuel & Mileage',
  'Office Supplies',
  'Software & Subscriptions',
  'Client Entertainment',
  'Communication & Internet',
  'Equipment & Hardware',
  'Medical',
  'Training & Events',
  'Other',
]

export const REIMBURSEMENT_STATUSES = [
  { value: 'pending', label: 'Pending', tone: 'warning' },
  { value: 'approved', label: 'Approved', tone: 'info' },
  { value: 'paid', label: 'Paid', tone: 'success' },
  { value: 'rejected', label: 'Rejected', tone: 'danger' },
]

export function reimbursementStatusMeta(status) {
  const key = String(status || 'pending').toLowerCase()
  return REIMBURSEMENT_STATUSES.find((s) => s.value === key) || REIMBURSEMENT_STATUSES[0]
}

export function formatInr(amount) {
  const num = Number(amount)
  if (!Number.isFinite(num)) return '₹0'
  const hasDecimals = Math.round(num * 100) % 100 !== 0
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num)
}

export function formatFileSize(bytes) {
  const num = Number(bytes)
  if (!Number.isFinite(num) || num <= 0) return ''
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${Math.round(num / 1024)} KB`
  return `${(num / (1024 * 1024)).toFixed(1)} MB`
}

const ACCEPTED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png'])
const ACCEPTED_EXTENSIONS = /\.(pdf|jpe?g|png)$/i
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_PDF_BYTES = 3 * 1024 * 1024

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Could not read the selected file.'))
    reader.readAsDataURL(file)
  })
}

function compressReceiptImage(dataUrl, mimeType) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const maxDim = 1600
      let { width, height } = img
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width)
          width = maxDim
        } else {
          width = Math.round((width * maxDim) / height)
          height = maxDim
        }
      }
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(dataUrl)
        return
      }
      if (mimeType === 'image/jpeg') {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, width, height)
      }
      ctx.drawImage(img, 0, 0, width, height)
      resolve(
        mimeType === 'image/png'
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL('image/jpeg', 0.85),
      )
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}

/**
 * Validates and reads a PDF, JPG, or PNG invoice/receipt into a serializable object.
 */
export async function readReceiptFile(file) {
  if (!file) throw new Error('Please choose a file to upload.')

  const mime = String(file.type || '').toLowerCase()
  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(file.name || '')
  const isImage =
    mime === 'image/jpeg' ||
    mime === 'image/png' ||
    /\.(jpe?g|png)$/i.test(file.name || '')

  if (!ACCEPTED_MIME_TYPES.has(mime) && !ACCEPTED_EXTENSIONS.test(file.name || '')) {
    throw new Error('Only PDF, JPG, or PNG files are supported.')
  }

  if (isPdf && file.size > MAX_PDF_BYTES) {
    throw new Error('PDF receipt must be 3 MB or smaller.')
  }
  if (isImage && file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image receipt must be 5 MB or smaller.')
  }

  const rawDataUrl = await readAsDataUrl(file)
  const resolvedMime = isPdf
    ? 'application/pdf'
    : mime === 'image/png' || /\.png$/i.test(file.name || '')
      ? 'image/png'
      : 'image/jpeg'

  const dataUrl = isImage ? await compressReceiptImage(rawDataUrl, resolvedMime) : rawDataUrl

  return {
    name: file.name || (isPdf ? 'receipt.pdf' : 'receipt.jpg'),
    type: resolvedMime,
    size: file.size || 0,
    dataUrl,
  }
}

export function emptyReimbursementForm(defaultEmployeeId = '') {
  return {
    employeeId: defaultEmployeeId,
    expenseDate: toISODate(),
    category: 'Travel',
    amount: '',
    receipt: null,
    purpose: '',
    description: '',
  }
}

export function reimbursementToFormValues(rec) {
  return {
    employeeId: rec?.employeeId || '',
    expenseDate: rec?.expenseDate || toISODate(),
    category: rec?.category || 'Travel',
    amount: rec?.amount != null ? String(rec.amount) : '',
    receipt: rec?.receipt || null,
    purpose: rec?.purpose || '',
    description: rec?.description || '',
  }
}

export function validateReimbursementForm(values) {
  const errors = {}
  if (!String(values.expenseDate || '').trim()) {
    errors.expenseDate = 'Please select the expense date.'
  }
  if (!String(values.category || '').trim()) {
    errors.category = 'Please choose an expense category.'
  }
  const rawAmount = String(values.amount ?? '').trim()
  const numericAmount = Number(rawAmount)
  if (!rawAmount) {
    errors.amount = 'Please enter the reimbursement amount.'
  } else if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    errors.amount = 'Enter a valid amount greater than ₹0.'
  }
  if (!values.receipt?.dataUrl) {
    errors.receipt = 'Please upload an invoice or receipt (PDF, JPG, or PNG).'
  }
  if (!String(values.purpose || '').trim()) {
    errors.purpose = 'Please describe why this reimbursement is required.'
  }
  return errors
}
