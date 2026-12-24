import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useCRM } from '../store/CRMContext';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { formatCurrency } from '../utils/format';
import {
  HairlineCard,
  PillChip,
  SheetModal,
} from '../components/MinimalPrimitives';

export const RoleSwitcherModal: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const { collectors, activeRole, setActiveRole } = useCRM();

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Switch View"
      subtitle="Preview permissions as owner or any collector"
      maxHeightPct="70%"
    >
      <HairlineCard padded={false}>
        <TouchableOpacity
          onPress={() => {
            setActiveRole({ type: 'admin' });
            onClose();
          }}
          style={[styles.roleRow, styles.divider]}
          activeOpacity={0.7}
        >
          <View style={[styles.roleIcon, { backgroundColor: colors.accentSoft }]}>
            <Feather name="award" size={15} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.roleName}>Owner / Admin</Text>
            <Text style={styles.roleSub}>Full revenue, permissions & all users</Text>
          </View>
          {activeRole.type === 'admin' ? (
            <Feather name="check" size={16} color={colors.accent} />
          ) : null}
        </TouchableOpacity>

        {collectors.map((col, idx) => {
          const selected =
            activeRole.type === 'collector' && activeRole.collectorId === col.id;
          return (
            <TouchableOpacity
              key={col.id}
              onPress={() => {
                setActiveRole({ type: 'collector', collectorId: col.id });
                onClose();
              }}
              style={[
                styles.roleRow,
                idx < collectors.length - 1 && styles.divider,
              ]}
              activeOpacity={0.7}
            >
              <View style={[styles.roleIcon, { backgroundColor: colors.advanceBg }]}>
                <Feather name="user" size={15} color={colors.advanceText} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.roleName}>{col.name}</Text>
                <Text style={styles.roleSub}>
                  {col.code} · {col.areaIds.length} zone
                  {col.areaIds.length === 1 ? '' : 's'}
                </Text>
              </View>
              {selected ? (
                <Feather name="check" size={16} color={colors.accent} />
              ) : null}
            </TouchableOpacity>
          );
        })}
      </HairlineCard>
    </SheetModal>
  );
};

export const AddCollectorModal: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const { areas, addCollector } = useCRM();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [selectedAreas, setSelectedAreas] = useState<string[]>([]);

  const toggleArea = (id: string) => {
    setSelectedAreas((curr) =>
      curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id]
    );
  };

  const handleSave = () => {
    if (!name.trim()) return;
    addCollector({
      name,
      phone,
      email: email.trim() || undefined,
      areaIds: selectedAreas,
    });
    setName('');
    setPhone('');
    setEmail('');
    setSelectedAreas([]);
    onClose();
  };

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="New Collector"
      subtitle="Default permissions applied — customize anytime"
      maxHeightPct="75%"
      footer={
        <TouchableOpacity
          onPress={handleSave}
          style={[styles.primaryBtn, !name.trim() && { opacity: 0.45 }]}
          disabled={!name.trim()}
          activeOpacity={0.82}
        >
          <Text style={styles.primaryBtnText}>Add Collector</Text>
        </TouchableOpacity>
      }
    >
      <View style={styles.field}>
        <Text style={styles.label}>Full name *</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="e.g. Suresh Raina"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>Phone number</Text>
        <TextInput
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="+91 98450 00000"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>Email (for collector OTP login)</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="collector@yourisp.com"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>Assign areas</Text>
        <View style={styles.chipWrap}>
          {areas.map((a) => (
            <PillChip
              key={a.id}
              label={`${a.name} (${a.code})`}
              compact
              active={selectedAreas.includes(a.id)}
              onPress={() => toggleArea(a.id)}
            />
          ))}
        </View>
      </View>
    </SheetModal>
  );
};

export const ManagePlansModal: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const { settings, plans, isAdmin, addPlan, deletePlan } = useCRM();
  const [name, setName] = useState('');
  const [speed, setSpeed] = useState('');
  const [price, setPrice] = useState('');

  const handleAdd = () => {
    const p = Number(price);
    const s = Number(speed);
    if (!name.trim() || !p) return;
    addPlan({
      name: name.trim(),
      speedMbps: s || 100,
      price: p,
      cycleDays: 30,
    });
    setName('');
    setSpeed('');
    setPrice('');
  };

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="ISP Plans"
      subtitle="Monthly broadband packages"
    >
      <HairlineCard padded={false}>
        {plans.map((p, idx) => (
          <View
            key={p.id}
            style={[styles.listRow, idx < plans.length - 1 && styles.divider]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.listTitle}>{p.name}</Text>
              <Text style={styles.listSub}>
                {p.speedMbps} Mbps · {p.cycleDays} days
              </Text>
            </View>
            <Text style={[styles.listPrice, typography.tabular]}>
              {formatCurrency(p.price, settings.currencySymbol)}
            </Text>
            {isAdmin ? (
              <TouchableOpacity
                onPress={() => deletePlan(p.id)}
                hitSlop={8}
                style={{ marginLeft: 10 }}
              >
                <Feather name="trash-2" size={14} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>
        ))}
      </HairlineCard>

      {isAdmin ? (
        <HairlineCard>
          <Text style={styles.cardHeading}>Add plan</Text>
          <View style={styles.inlineInputs}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Name"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { flex: 1.4 }]}
            />
            <TextInput
              value={speed}
              onChangeText={setSpeed}
              placeholder="Mbps"
              keyboardType="numeric"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { flex: 0.8 }, typography.tabular]}
            />
            <TextInput
              value={price}
              onChangeText={setPrice}
              placeholder={settings.currencySymbol}
              keyboardType="numeric"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { flex: 0.9 }, typography.tabular]}
            />
          </View>
          <TouchableOpacity
            onPress={handleAdd}
            disabled={!name.trim() || !Number(price)}
            style={[
              styles.primaryBtn,
              { marginTop: 10, height: 40 },
              (!name.trim() || !Number(price)) && { opacity: 0.45 },
            ]}
          >
            <Text style={styles.primaryBtnText}>Add plan</Text>
          </TouchableOpacity>
        </HairlineCard>
      ) : null}
    </SheetModal>
  );
};

export const ManageAreasModal: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const { areas, customers, isAdmin, addArea, deleteArea } = useCRM();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');

  const handleAdd = () => {
    if (!name.trim()) return;
    addArea(name, code || name.slice(0, 3));
    setName('');
    setCode('');
  };

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Areas & Zones"
      subtitle="Service zones assigned to collectors"
    >
      <HairlineCard padded={false}>
        {areas.map((a, idx) => {
          const count = customers.filter((c) => c.areaId === a.id).length;
          return (
            <View
              key={a.id}
              style={[styles.listRow, idx < areas.length - 1 && styles.divider]}
            >
              <View style={styles.codeBadge}>
                <Text style={[styles.codeBadgeText, typography.tabular]}>
                  {a.code}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.listTitle}>{a.name}</Text>
                <Text style={styles.listSub}>
                  {count} customer{count === 1 ? '' : 's'}
                </Text>
              </View>
              {isAdmin ? (
                <TouchableOpacity onPress={() => deleteArea(a.id)} hitSlop={8}>
                  <Feather name="trash-2" size={14} color={colors.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>
          );
        })}
      </HairlineCard>

      {isAdmin ? (
        <HairlineCard>
          <Text style={styles.cardHeading}>Add zone</Text>
          <View style={styles.inlineInputs}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Area name (e.g. MG Road)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { flex: 1.8 }]}
            />
            <TextInput
              value={code}
              onChangeText={setCode}
              placeholder="Code"
              autoCapitalize="characters"
              maxLength={4}
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { flex: 0.7 }]}
            />
          </View>
          <TouchableOpacity
            onPress={handleAdd}
            disabled={!name.trim()}
            style={[
              styles.primaryBtn,
              { marginTop: 10, height: 40 },
              !name.trim() && { opacity: 0.45 },
            ]}
          >
            <Text style={styles.primaryBtnText}>Add zone</Text>
          </TouchableOpacity>
        </HairlineCard>
      ) : null}
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  roleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  roleIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleName: {
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.text,
  },
  roleSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 1,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 11,
    height: 40,
    fontSize: 13.5,
    color: colors.text,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  primaryBtn: {
    backgroundColor: colors.accent,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: colors.textInverse,
    fontSize: 14.5,
    fontWeight: '600',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
  },
  listTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  listSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 1,
  },
  listPrice: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  cardHeading: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: colors.textMuted,
    marginBottom: 8,
  },
  inlineInputs: {
    flexDirection: 'row',
    gap: 7,
  },
  codeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: radius.xs,
    backgroundColor: colors.surfaceMuted,
  },
  codeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
});
