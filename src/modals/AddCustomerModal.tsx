import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useCRM } from '../store/CRMContext';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Customer, PaymentMode, PLAN_TERMS, PlanTermMonths } from '../types/crm';
import { addDaysISO, formatFullDate, getTermDays, getTodayISO } from '../utils/dates';
import { formatCurrency } from '../utils/format';
import { PillChip, SheetModal } from '../components/MinimalPrimitives';

interface AddCustomerModalProps {
  visible: boolean;
  editingCustomer?: Customer | null;
  onClose: () => void;
}

export const AddCustomerModal: React.FC<AddCustomerModalProps> = ({
  visible,
  editingCustomer,
  onClose,
}) => {
  const {
    settings,
    areas,
    plans,
    collectors,
    activeCollector,
    addCustomer,
    updateCustomer,
  } = useCRM();

  const [userId, setUserId] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [areaId, setAreaId] = useState('');
  const [planId, setPlanId] = useState('');
  const [termMonths, setTermMonths] = useState<PlanTermMonths>(1);
  const [collectorId, setCollectorId] = useState('');
  const [monthlyAmount, setMonthlyAmount] = useState('');
  const [dueDate, setDueDate] = useState(getTodayISO());
  const [status, setStatus] = useState<'unpaid' | 'paid'>('unpaid');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('offline');
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setError('');
    if (editingCustomer) {
      setUserId(editingCustomer.userId);
      setName(editingCustomer.name);
      setPhone(editingCustomer.phone);
      setAddress(editingCustomer.address);
      setAreaId(editingCustomer.areaId);
      setPlanId(editingCustomer.planId);
      setTermMonths(editingCustomer.termMonths || 1);
      setCollectorId(editingCustomer.collectorId);
      setMonthlyAmount(String(editingCustomer.monthlyAmount));
      setDueDate(editingCustomer.dueDate);
      setStatus(editingCustomer.status);
      setPaymentMode(editingCustomer.paymentMode ?? 'offline');
      setAdvanceAmount(
        editingCustomer.advanceBalance > 0
          ? String(editingCustomer.advanceBalance)
          : ''
      );
      setFollowUpDate(editingCustomer.followUpDate ?? '');
      setNotes(editingCustomer.notes ?? '');
    } else {
      const defaultPlan = plans[1] ?? plans[0];
      const defaultArea =
        (activeCollector && areas.find((a) => activeCollector.areaIds.includes(a.id))) ??
        areas[0];
      const defaultCol = activeCollector ?? collectors[0];
      setUserId(`${settings.userPrefix}-${settings.nextUserNumber}`);
      setName('');
      setPhone('');
      setAddress('');
      setAreaId(defaultArea?.id ?? '');
      setPlanId(defaultPlan?.id ?? '');
      setTermMonths(1);
      setCollectorId(defaultCol?.id ?? '');
      setMonthlyAmount(defaultPlan ? String(defaultPlan.price) : '');
      setDueDate(getTodayISO());
      setStatus('unpaid');
      setPaymentMode('offline');
      setAdvanceAmount('');
      setFollowUpDate('');
      setNotes('');
    }
    // Only reset when opening the sheet or switching which customer is being edited
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, editingCustomer?.id]);

  const handleSelectPlan = (id: string) => {
    setPlanId(id);
    const p = plans.find((x) => x.id === id);
    if (p) setMonthlyAmount(String(p.price * termMonths));
  };

  const handleSelectTerm = (term: PlanTermMonths) => {
    setTermMonths(term);
    const p = plans.find((x) => x.id === planId);
    if (p) setMonthlyAmount(String(p.price * term));
  };

  const handleSave = () => {
    if (!name.trim()) {
      setError('Enter the customer name.');
      return;
    }
    const amt = Number(monthlyAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid bill amount.');
      return;
    }
    const adv = advanceAmount.trim() ? Math.max(0, Number(advanceAmount) || 0) : 0;

    if (editingCustomer) {
      const ok = updateCustomer(editingCustomer.id, {
        userId,
        name,
        phone,
        address,
        areaId,
        planId,
        termMonths,
        collectorId,
        monthlyAmount: amt,
        dueDate,
        advanceBalance: adv,
        followUpDate: followUpDate || undefined,
        notes,
      });
      if (ok) onClose();
    } else {
      const created = addCustomer({
        userId,
        name,
        phone,
        address,
        areaId,
        planId,
        termMonths,
        collectorId,
        monthlyAmount: amt,
        dueDate,
        status,
        paymentMode,
        advanceBalance: adv,
        followUpDate: followUpDate || undefined,
        notes,
      });
      if (created) onClose();
    }
  };

  const duePresets = [
    { label: 'Today', value: getTodayISO() },
    { label: 'Tomorrow', value: addDaysISO(1) },
    { label: '+7 days', value: addDaysISO(7) },
    { label: '+30 days', value: addDaysISO(30) },
  ];

  const followPresets = [
    { label: 'None', value: '' },
    { label: 'Today', value: getTodayISO() },
    { label: 'Tomorrow', value: addDaysISO(1) },
    { label: '+3 days', value: addDaysISO(3) },
  ];

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={editingCustomer ? 'Edit Customer' : 'New Customer'}
      subtitle={
        editingCustomer
          ? editingCustomer.userId
          : 'Plan amount & collector auto-filled'
      }
      footer={
        <TouchableOpacity
          onPress={handleSave}
          activeOpacity={0.82}
          style={styles.saveBtn}
        >
          <Text style={styles.saveBtnText}>
            {editingCustomer ? 'Save Changes' : 'Create Customer'}
          </Text>
        </TouchableOpacity>
      }
    >
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.twoCol}>
        <View style={{ flex: 1.5, gap: 6 }}>
          <Text style={styles.label}>Full name *</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. Aarav Verma"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.label}>User ID</Text>
          <TextInput
            value={userId}
            onChangeText={setUserId}
            autoCapitalize="characters"
            placeholder={`${settings.userPrefix}-${settings.nextUserNumber}`}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, typography.tabular]}
          />
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Phone number</Text>
        <TextInput
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="98450 00000"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Address / Flat</Text>
        <TextInput
          value={address}
          onChangeText={setAddress}
          placeholder="House no., street, landmark"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Service Area</Text>
        <View style={styles.chipWrap}>
          {areas.map((a) => (
            <PillChip
              key={a.id}
              label={a.name}
              active={areaId === a.id}
              compact
              onPress={() => {
                setAreaId(a.id);
                const matchedCol = collectors.find((col) =>
                  col.areaIds.includes(a.id)
                );
                if (matchedCol && !editingCustomer) setCollectorId(matchedCol.id);
              }}
            />
          ))}
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>ISP Plan</Text>
        <View style={styles.planGrid}>
          {plans.map((p) => {
            const active = planId === p.id;
            return (
              <TouchableOpacity
                key={p.id}
                onPress={() => handleSelectPlan(p.id)}
                activeOpacity={0.75}
                style={[styles.planCard, active && styles.planCardActive]}
              >
                <Text
                  style={[styles.planName, active && { color: colors.textInverse }]}
                >
                  {p.name}
                </Text>
                <Text
                  style={[
                    styles.planMeta,
                    typography.tabular,
                    active && { color: colors.textInverse, opacity: 0.72 },
                  ]}
                >
                  {p.speedMbps} Mbps · {formatCurrency(p.price, settings.currencySymbol)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.field}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>Plan term</Text>
          <Text style={styles.validPreview}>
            Valid till {formatFullDate(addDaysISO(getTermDays(termMonths), getTodayISO()))}
          </Text>
        </View>
        <View style={styles.termRow}>
          {PLAN_TERMS.map((t) => {
            const active = termMonths === t.months;
            return (
              <TouchableOpacity
                key={t.months}
                onPress={() => handleSelectTerm(t.months)}
                activeOpacity={0.75}
                style={[styles.termBtn, active && styles.termBtnActive]}
              >
                <Text
                  style={[
                    styles.termBtnText,
                    typography.tabular,
                    active && styles.termBtnTextActive,
                  ]}
                >
                  {t.short}
                </Text>
                <Text
                  style={[
                    styles.termBtnSub,
                    typography.tabular,
                    active && { color: colors.textInverse, opacity: 0.72 },
                  ]}
                >
                  {t.days}d
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.twoCol}>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.label}>
            {termMonths === 1 ? 'Monthly bill' : `${termMonths}-mo total`} ({settings.currencySymbol})
          </Text>
          <TextInput
            value={monthlyAmount}
            onChangeText={setMonthlyAmount}
            keyboardType="numeric"
            placeholder="699"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, typography.tabular]}
          />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.label}>Advance balance ({settings.currencySymbol})</Text>
          <TextInput
            value={advanceAmount}
            onChangeText={setAdvanceAmount}
            keyboardType="numeric"
            placeholder="0"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, typography.tabular]}
          />
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Assigned Collector</Text>
        <View style={styles.chipWrap}>
          {collectors.map((col) => (
            <PillChip
              key={col.id}
              label={`${col.name.split(' ')[0]} · ${col.code}`}
              active={collectorId === col.id}
              compact
              onPress={() => setCollectorId(col.id)}
            />
          ))}
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Due date</Text>
        <View style={styles.chipWrap}>
          {duePresets.map((d) => (
            <PillChip
              key={d.label}
              label={d.label}
              active={dueDate === d.value}
              compact
              onPress={() => setDueDate(d.value)}
            />
          ))}
        </View>
      </View>

      {!editingCustomer ? (
        <View style={styles.field}>
          <Text style={styles.label}>Initial payment status</Text>
          <View style={styles.chipWrap}>
            <PillChip
              label="Unpaid"
              active={status === 'unpaid'}
              compact
              dotColor={colors.unpaidDot}
              onPress={() => setStatus('unpaid')}
            />
            <PillChip
              label="Paid · Offline"
              active={status === 'paid' && paymentMode === 'offline'}
              compact
              dotColor={colors.paidDot}
              onPress={() => {
                setStatus('paid');
                setPaymentMode('offline');
              }}
            />
            <PillChip
              label="Paid · Online"
              active={status === 'paid' && paymentMode === 'online'}
              compact
              dotColor={colors.advanceDot}
              onPress={() => {
                setStatus('paid');
                setPaymentMode('online');
              }}
            />
          </View>
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={styles.label}>Follow-up date</Text>
        <View style={styles.chipWrap}>
          {followPresets.map((d) => (
            <PillChip
              key={d.label}
              label={d.label}
              active={followUpDate === d.value}
              compact
              onPress={() => setFollowUpDate(d.value)}
            />
          ))}
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Notes</Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Preferred collection time, router location, etc."
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { minHeight: 68, textAlignVertical: 'top', paddingTop: 10 }]}
          multiline
        />
      </View>
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  validPreview: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.accent,
  },
  termRow: {
    flexDirection: 'row',
    gap: 8,
  },
  termBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  termBtnActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  termBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  termBtnTextActive: {
    color: colors.textInverse,
  },
  termBtnSub: {
    fontSize: 10.5,
    color: colors.textMuted,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
    color: colors.text,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  planGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  planCard: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    minWidth: '47%',
    flexGrow: 1,
  },
  planCardActive: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  planName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.text,
  },
  planMeta: {
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 2,
  },
  errorBox: {
    backgroundColor: colors.unpaidBg,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.sm,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: colors.unpaidText,
  },
  saveBtn: {
    backgroundColor: colors.accent,
    height: 46,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: colors.textInverse,
    fontSize: 15,
    fontWeight: '600',
  },
});
