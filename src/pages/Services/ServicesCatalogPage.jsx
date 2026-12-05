import { useCallback, useMemo, useState } from 'react'
import { Package, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useCatalogItems } from '../../hooks/useCollections.js'
import {
  createCatalogItem,
  deleteCatalogItem,
  updateCatalogItem,
} from '../../services/db/catalogService.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import { TextareaInput, TextInput } from '../../components/common/FormField/FormField.jsx'
import {
  FieldRow,
  InfoTip,
  SelectOrTypeCombobox,
} from '../../components/common/HorizontalForm/HorizontalForm.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import SearchInput from '../../components/common/SearchInput/SearchInput.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import styles from './ServicesCatalogPage.module.css'

const UNIT_OPTIONS = [
  'pcs',
  'box',
  'hrs',
  'days',
  'month',
  'project',
  'session',
  'kg',
  'g',
  'mg',
  'l',
  'ml',
  'm',
  'cm',
  'ft',
  'in',
  'km',
  'lb',
  'dz',
]

const TYPE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'goods', label: 'Goods' },
  { id: 'service', label: 'Service' },
]

const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/

function emptyItemForm() {
  return {
    name: '',
    type: 'goods',
    unit: '',
    sellingPrice: '',
    description: '',
  }
}

function validateItem(values) {
  const errors = {}
  if (!values.name.trim()) {
    errors.name = 'Item name is required.'
  }

  const rawPrice = String(values.sellingPrice ?? '').trim()
  if (!rawPrice) {
    errors.sellingPrice = 'Selling price is required.'
  } else if (!PRICE_PATTERN.test(rawPrice)) {
    errors.sellingPrice = 'Enter a valid amount (up to 2 decimal places).'
  }
  return errors
}

function formatInr(amount) {
  const num = Number(amount)
  if (!Number.isFinite(num)) return 'INR 0.00'
  return `INR ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function ServicesCatalogPage() {
  const { items, loading, error } = useCatalogItems()
  const [values, setValues] = useState(emptyItemForm)
  const [errors, setErrors] = useState({})
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [pendingDelete, setPendingDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const unitSuggestions = useMemo(() => {
    const customUnits = items.map((item) => item.unit).filter(Boolean)
    return [...new Set([...UNIT_OPTIONS, ...customUnits])]
  }, [items])

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false
      if (!q) return true
      return [item.name, item.unit, item.description, item.type].some((field) =>
        String(field || '').toLowerCase().includes(q),
      )
    })
  }, [items, query, typeFilter])

  const handleChange = useCallback((event) => {
    const { name, value } = event.target
    setValues((prev) => ({ ...prev, [name]: value }))
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev))
  }, [])

  const handleReset = useCallback(() => {
    setValues(emptyItemForm())
    setErrors({})
    setEditingId(null)
  }, [])

  const handleEdit = useCallback((item) => {
    setEditingId(item.id)
    setValues({
      name: item.name || '',
      type: item.type === 'service' ? 'service' : 'goods',
      unit: item.unit || '',
      sellingPrice: item.sellingPrice != null ? String(item.sellingPrice) : '',
      description: item.description || '',
    })
    setErrors({})
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return

    const nextErrors = validateItem(values)
    setErrors(nextErrors)

    const errorKeys = Object.keys(nextErrors)
    if (errorKeys.length) {
      const targetId = errorKeys[0] === 'name' ? 'item-name' : 'item-sellingPrice'
      requestAnimationFrame(() => document.getElementById(targetId)?.focus())
      return
    }

    const payload = {
      name: values.name.trim(),
      type: values.type,
      unit: values.unit.trim(),
      currency: 'INR',
      sellingPrice: Number(values.sellingPrice.trim()),
      description: values.description.trim(),
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateCatalogItem(editingId, payload)
        setToast(`“${payload.name}” updated.`)
      } else {
        await createCatalogItem(payload)
        setToast(`“${payload.name}” added to catalog.`)
      }
      handleReset()
    } catch (err) {
      setToast({ text: dbErrorMessage(err), tone: 'error' })
    }
    setSaving(false)
  }

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return
    const target = pendingDelete
    setPendingDelete(null)
    try {
      await deleteCatalogItem(target.id)
      if (editingId === target.id) handleReset()
      setToast(`Removed “${target.name}” from catalog.`)
    } catch (err) {
      setToast({ text: dbErrorMessage(err), tone: 'error' })
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="Services / Product Catalog"
        subtitle="Add goods or services and manage selling rates for quotes and invoices."
      />

      <form onSubmit={handleSubmit} noValidate className={styles.formCard} aria-labelledby="catalog-form-title">
        <div className={styles.cardHeader}>
          <h2 id="catalog-form-title" className={styles.cardTitle}>
            {editingId ? 'Edit Item' : 'New Item'}
          </h2>
        </div>

        <div className={styles.topRows}>
          <FieldRow
            label="Name"
            htmlFor="item-name"
            required
            error={errors.name}
            errorId="item-name-error"
          >
            <TextInput
              id="item-name"
              name="name"
              autoComplete="off"
              placeholder="Enter item or service name"
              value={values.name}
              onChange={handleChange}
              invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'item-name-error' : undefined}
            />
          </FieldRow>

          <FieldRow
            label="Type"
            info="Select Goods for physical products or Service for billable services."
            infoVariant="help"
            asFieldset
          >
            <div className={styles.radioGroup}>
              <label htmlFor="item-type-goods" className={styles.radioOption}>
                <input
                  id="item-type-goods"
                  name="type"
                  type="radio"
                  value="goods"
                  checked={values.type === 'goods'}
                  onChange={handleChange}
                  className={styles.radioInput}
                />
                <span>Goods</span>
              </label>

              <label htmlFor="item-type-service" className={styles.radioOption}>
                <input
                  id="item-type-service"
                  name="type"
                  type="radio"
                  value="service"
                  checked={values.type === 'service'}
                  onChange={handleChange}
                  className={styles.radioInput}
                />
                <span>Service</span>
              </label>
            </div>
          </FieldRow>

          <FieldRow
            label="Unit"
            htmlFor="item-unit"
            info="Measurement unit shown on invoices and quotes (for example: pcs, hrs, kg, or month)."
            infoVariant="help"
          >
            <SelectOrTypeCombobox
              id="item-unit"
              name="unit"
              value={values.unit}
              options={unitSuggestions}
              placeholder="Select or type to add"
              emptyMessage="Type any unit (e.g. pcs, hrs, month)"
              ariaLabel="Unit suggestions"
              onChange={handleChange}
            />
          </FieldRow>
        </div>

        <section className={styles.salesSection} aria-labelledby="sales-info-heading">
          <h3 id="sales-info-heading" className={styles.sectionTitle}>
            Sales Information
          </h3>

          <div className={styles.salesGrid}>
            <div className={styles.salesCol}>
              <div className={styles.salesLabelWrap}>
                <label htmlFor="item-sellingPrice" className={styles.salesLabelRequired}>
                  <span className={styles.dashedLabel}>Selling Price</span>
                  <span className={styles.requiredMark} aria-hidden="true">
                    *
                  </span>
                </label>
                <InfoTip
                  label="Selling Price"
                  text="Default rate charged to customers per unit in INR."
                  iconVariant="help"
                />
              </div>

              <div className={styles.salesControlWrap}>
                <div
                  className={`${styles.priceInputGroup} ${
                    errors.sellingPrice ? styles.controlInvalid : ''
                  }`}
                >
                  <span className={styles.currencyPrefix}>INR</span>
                  <span className={styles.priceDivider} aria-hidden="true" />
                  <input
                    id="item-sellingPrice"
                    name="sellingPrice"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    value={values.sellingPrice}
                    onChange={handleChange}
                    aria-required="true"
                    aria-invalid={Boolean(errors.sellingPrice) || undefined}
                    aria-describedby={errors.sellingPrice ? 'item-price-error' : undefined}
                    className={styles.priceInput}
                  />
                </div>
                {errors.sellingPrice && (
                  <p id="item-price-error" className={styles.errorText}>
                    {errors.sellingPrice}
                  </p>
                )}
              </div>
            </div>

            <div className={styles.salesCol}>
              <label htmlFor="item-description" className={styles.salesLabel}>
                Description
              </label>
              <div className={styles.salesControlWrap}>
                <TextareaInput
                  id="item-description"
                  name="description"
                  rows={3}
                  placeholder="Describe what is included in this product or service"
                  value={values.description}
                  onChange={handleChange}
                  className={styles.descriptionInput}
                />
              </div>
            </div>
          </div>
        </section>

        <footer className={styles.formFooter}>
          <Button variant="soft" icon={RotateCcw} onClick={handleReset} disabled={saving}>
            {editingId ? 'Cancel edit' : 'Reset'}
          </Button>
          <Button type="submit" icon={Plus} disabled={saving}>
            {saving ? 'Saving…' : editingId ? 'Update item' : 'Save item'}
          </Button>
        </footer>
      </form>

      {/* Catalog Items Directory */}
      <section className={styles.listCard} aria-labelledby="catalog-table-caption">
        <div className={styles.listToolbar}>
          <div className={styles.listTitleRow}>
            <h2 id="catalog-table-caption" className={styles.cardTitle}>
              Catalog Items
            </h2>
            <Badge tone="neutral">{items.length}</Badge>
          </div>

          <div className={styles.listFilters}>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search items, units or description"
              className={styles.searchBox}
            />
            <div className={styles.filterPills} role="group" aria-label="Filter by item type">
              {TYPE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={typeFilter === f.id}
                  onClick={() => setTypeFilter(f.id)}
                  className={`${styles.filterPill} ${
                    typeFilter === f.id ? styles.filterPillActive : ''
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <DataStatus loading={loading} error={error} rows={3} label="Loading catalog items" />

        {!loading && !error && !filteredItems.length && (
          <EmptyState
            icon={Package}
            title={items.length ? 'No matching items' : 'No catalog items yet'}
            description={
              items.length
                ? 'Try clearing your search or switching the type filter.'
                : 'Add your first product or service using the New Item form above.'
            }
          />
        )}

        {!loading && !error && filteredItems.length > 0 && (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="catalog-table-caption"
            className={styles.tableWrap}
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Type</th>
                  <th scope="col">Unit</th>
                  <th scope="col">Selling Price</th>
                  <th scope="col" className={styles.actionsHeader}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => (
                  <tr key={item.id}>
                    <th scope="row" className={styles.itemHeaderCell}>
                      <p className={styles.itemName}>{item.name}</p>
                      {item.description && (
                        <p className={styles.itemDesc} title={item.description}>
                          {item.description}
                        </p>
                      )}
                    </th>
                    <td>
                      <Badge tone={item.type === 'service' ? 'info' : 'purple'}>
                        {item.type === 'service' ? 'Service' : 'Goods'}
                      </Badge>
                    </td>
                    <td className={styles.unitCell}>{item.unit || '—'}</td>
                    <td className={styles.priceCell}>{formatInr(item.sellingPrice)}</td>
                    <td>
                      <div className={styles.rowActions}>
                        <IconButton
                          icon={Pencil}
                          label={`Edit ${item.name}`}
                          variant="ghost"
                          size={15}
                          onClick={() => handleEdit(item)}
                        />
                        <IconButton
                          icon={Trash2}
                          label={`Delete ${item.name}`}
                          variant="ghost"
                          size={15}
                          className={styles.deleteBtn}
                          onClick={() => setPendingDelete(item)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete catalog item"
        message={`Remove “${pendingDelete?.name || 'this item'}” from Services / Product Catalog?`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default ServicesCatalogPage
