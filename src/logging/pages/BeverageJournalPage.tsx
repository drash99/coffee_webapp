import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { AppUser } from '../../auth/types';
import { getSupabaseClient } from '../../config/supabase';
import { useI18n } from '../../i18n/I18nProvider';
import { BeverageDetailsFields, BeverageDetailValues, BeverageField as Field, BeverageItemFields, DetailValue,
  beverageInputClass as inputClass } from '../components/BeverageFields';
import { FlavorWheelPicker } from '../components/FlavorWheelPicker';
import { NewEntryRating, NewEntrySection, SavedProductControls, newEntrySubmitClass } from '../components/NewEntryForm';
import { PhotoImportPanel } from '../components/PhotoImportPanel';
import { localGetAllData, localSaveData } from '../storage';
import { saveCloudData, type BeanlogSaveData } from '../storage/cloudDb';
import { validateLocalData } from '../storage/localDataValidation';
import type { BeanRow, FlavorNote } from '../types';
import { beverageTypeOf, type NonCoffeeBeverage as Category } from '../utils/beverage';
import { buildBeverageImportPrompt, parseBeverageImportJson } from '../utils/beanJsonImport';
import { beanDisplayLabel } from '../utils/beanLabel';
import { beverageItemFields, beverageTastingFields, beverageWaterTemperature, parseBeverageDetails,
  productDraft, productFields, textDetails, type DetailsDraft } from '../utils/beverageFields';
import { todayYMD } from '../utils/formatting';
import { fetchAllRows } from '../utils/pagination';
import { getStorageErrorMessage } from '../utils/storageError';

type Props = { user: AppUser; isGuest: boolean; category: Category; initialBeanUid?: string };
type RecordDraft = { date: string; notes: FlavorNote[]; text: string; rating: number; water: string; temp: string; method: string; details: DetailsDraft };

const nullable = (text: string) => text.trim() || null;
type SaveSection = 'product' | 'record';
type Status = { section: SaveSection; error?: boolean; text: string };

function EntryStatus({ status, section }: { status: Status | null; section: SaveSection }) {
  if (status?.section !== section) return null;
  return <p role={status.error ? 'alert' : 'status'} className={status.error
    ? 'rounded-lg border border-red-100 bg-red-50 p-2 text-sm text-red-700'
    : 'rounded-lg border border-green-100 bg-green-50 p-2 text-sm text-green-800'}>{status.text}</p>;
}

function recordDraft(): RecordDraft {
  return { date: todayYMD(), notes: [], text: '', rating: 0, water: '', temp: '', method: '', details: {} };
}

export function BeverageJournalPage({ user, isGuest, category, initialBeanUid }: Props) {
  const { t } = useI18n();
  const [items, setItems] = useState<BeanRow[]>([]);
  const [itemId, setItemId] = useState(initialBeanUid ?? '');
  const [item, setItem] = useState(() => productDraft(category));
  const [record, setRecord] = useState(() => recordDraft());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<SaveSection | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const loadVersion = useRef(0);
  const pending = useRef(false);
  const draftItemId = useRef('');
  const draftRecordId = useRef('');
  const selectedItem = items.find(row => row.uid === itemId);
  const importPrompt = useMemo(() => buildBeverageImportPrompt(category, items), [category, items]);

  async function refresh() {
    const version = ++loadVersion.current;
    setLoading(true);
    try {
      let beans: BeanRow[];
      if (isGuest) {
        const local = localGetAllData();
        validateLocalData(local, { allowOrphanLabels: true });
        beans = local.beans;
      } else {
        const client = getSupabaseClient();
        beans = await fetchAllRows<BeanRow>(() => client.from('beans').select('*')
          .eq('beverage_type', category).order('created_at', { ascending: false }).order('uid'));
      }
      if (version !== loadVersion.current) return;
      setItems(beans.filter(row => beverageTypeOf(row) === category)
        .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')));
    } catch (error) {
      if (version === loadVersion.current) setStatus({ section: 'product', error: true, text: getStorageErrorMessage(error, t('common.loadFailed'), t) });
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
    return () => { loadVersion.current++; };
  }, [user.uid, isGuest, category, initialBeanUid]);

  function applyPhotoImport(raw: string) {
    const { beverage_details, ...fields } = parseBeverageImportJson(raw, category);
    draftItemId.current = '';
    setItem({ ...productDraft(category), ...fields, details: textDetails(beverage_details) });
    setStatus(null);
  }

  async function run(section: SaveSection, action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setSaving(section);
    setStatus(null);
    try {
      await action();
      setStatus({ section, text: t('beverage.saved') });
      await refresh();
    } catch (error) {
      setStatus({ section, error: true, text: getStorageErrorMessage(error, t('newBrew.error.saveFailed'), t) });
    } finally {
      pending.current = false;
      setSaving(null);
    }
  }

  function save(saveItemOnly: boolean) {
    void run(saveItemOnly ? 'product' : 'record', async () => {
      const data: BeanlogSaveData = {};
      const beanUid = selectedItem?.uid ?? (draftItemId.current ||= crypto.randomUUID());
      if (!selectedItem) {
        if (!item.bean_name.trim()) throw new Error(t('beverage.error.name'));
        data.beans = [{
          uid: beanUid, ...productFields(item), beverage_type: category,
          beverage_details: parseBeverageDetails(item.details, beverageItemFields[category], t),
        }];
      }
      if (!saveItemOnly) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date) || !Number.isFinite(Date.parse(record.date))
          || new Date(record.date).toISOString().slice(0, 10) !== record.date) {
          throw new Error(t('beverage.error.required'));
        }
        data.brews = [{
          grinder_uid: null, grinder_setting: null, recipe: null, coffee_dose_g: null, coffee_yield_g: null,
          coffee_tds: null, water: null, water_temp_c: null, grind_median_um: null, extraction_note: null,
          uid: (draftRecordId.current ||= crypto.randomUUID()), bean_uid: beanUid,
          brew_date: new Date(record.date + 'T12:00:00').toISOString(),
          ...(category === 'tea' ? { water: nullable(record.water), water_temp_c: beverageWaterTemperature(record.temp, t), recipe: nullable(record.method) } : {}),
          taste_note: nullable(record.text), taste_flavor_notes: record.notes, rating: record.rating || null,
          beverage_details: parseBeverageDetails(record.details, beverageTastingFields[category], t),
        }];
      }
      if (isGuest) localSaveData(data);
      else await saveCloudData(data);
      draftItemId.current = '';
      draftRecordId.current = '';
      if (!saveItemOnly) setRecord(recordDraft());
      setItemId(beanUid);
    });
  }

  return <form onSubmit={event => { event.preventDefault(); save(false); }}>
    <fieldset disabled={saving !== null || loading} className="min-w-0 space-y-6">
      <NewEntrySection title={t(`beverage.${category}`)} action={
        <button type="button" className="rounded-lg border bg-white p-2 text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          disabled={saving !== null || loading} onClick={() => void refresh()}
          title={t('beanHistory.refresh')} aria-label={t('beanHistory.refresh')}><RefreshCw size={16} aria-hidden="true" /></button>
      }>
        <SavedProductControls
          label={t('beverage.savedItem')} emptyLabel={t(`beverage.newItem.${category}`)}
          value={selectedItem?.uid ?? ''} options={items.map(row => ({
            value: row.uid, label: beanDisplayLabel(row, t('common.none')),
          }))}
          onChange={uid => {
            draftItemId.current = '';
            setItemId(uid); setItem(productDraft(category)); setStatus(null);
          }}
          save={selectedItem ? undefined : {
            label: t(saving === 'product' ? 'newBrew.save.saving' : 'beverage.saveItem'), onClick: () => save(true),
          }}
        />
        {loading && <p role="status" className="text-sm text-gray-500">{t('beanHistory.refresh.loading')}</p>}
        <EntryStatus status={status} section="product" />
        {selectedItem ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {selectedItem.producer && <DetailValue label={t('bean.field.producer')}>{selectedItem.producer}</DetailValue>}
          <BeverageDetailValues fields={beverageItemFields[category]} values={selectedItem.beverage_details} />
        </div> : <>
          <PhotoImportPanel prompt={importPrompt} onImport={applyPhotoImport} />
          <BeverageItemFields category={category} draft={item} set={setItem} />
        </>}
      </NewEntrySection>
      <NewEntrySection title={t(`beverage.new.${category}`)}>
        <NewEntryRating value={record.rating} onChange={rating => setRecord({ ...record, rating })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('beverage.date')}><input className={inputClass} type="date" required value={record.date}
            onChange={e => setRecord({ ...record, date: e.target.value })} /></Field>
          {category === 'tea' && <>
            <Field label={t('brew.field.water')}><input className={inputClass} value={record.water}
              onChange={e => setRecord({ ...record, water: e.target.value })} /></Field>
            <Field label={t('brew.field.waterTemp', { unit: 'C' })}><input className={inputClass} type="number" step="any" min="0" max="100"
              inputMode="decimal" value={record.temp} onChange={e => setRecord({ ...record, temp: e.target.value })} /></Field>
          </>}
        </div>
        <BeverageDetailsFields fields={beverageTastingFields[category]} values={record.details} change={details => setRecord({ ...record, details })} />
        {category === 'tea' && <Field label={t('brew.field.recipe')}><textarea rows={4} className={inputClass}
          value={record.method} onChange={e => setRecord({ ...record, method: e.target.value })} /></Field>}
        <FlavorWheelPicker beverageType={category} label={t('beverage.flavorNotes')} value={record.notes}
          onChange={notes => setRecord({ ...record, notes })} />
        <Field label={t('beverage.notes')}><textarea rows={4} className={inputClass} value={record.text}
          onChange={e => setRecord({ ...record, text: e.target.value })} /></Field>
        <EntryStatus status={status} section="record" />
        <button type="submit" className={newEntrySubmitClass}>{t(saving === 'record' ? 'newBrew.save.saving' : 'beverage.record')}</button>
      </NewEntrySection>
    </fieldset>
  </form>;
}
