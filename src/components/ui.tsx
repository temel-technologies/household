import { SymbolView } from 'expo-symbols';
import { createContext, useContext, useState } from 'react';
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Switch,
  Text as RNText,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Member } from '@/lib/types';
import { fonts, MAX_WIDTH, Palette, radius, space, usePalette } from '@/theme';

export type SymbolName = ComponentProps<typeof SymbolView>['name'];

export function Icon({ name, size = 20, color }: { name: SymbolName; size?: number; color?: string }) {
  const p = usePalette();
  return <SymbolView name={name} size={size} tintColor={color ?? p.text} />;
}

type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption' | 'mono';

export function Text({
  variant = 'body',
  color,
  style,
  children,
  numberOfLines,
  onPress,
  accessibilityRole,
  selectable,
}: PropsWithChildren<{
  variant?: TextVariant;
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  onPress?: () => void;
  accessibilityRole?: 'link' | 'button';
  /** lets the text be selected and copied */
  selectable?: boolean;
}>) {
  const p = usePalette();
  return (
    <RNText
      selectable={selectable}
      numberOfLines={numberOfLines}
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      style={[textStyles[variant], { color: color ?? p.text }, style]}>
      {children}
    </RNText>
  );
}

const textStyles = StyleSheet.create({
  display: { fontFamily: fonts.body, fontSize: 30, fontWeight: '700', letterSpacing: -0.6 },
  title: { fontFamily: fonts.body, fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  heading: { fontFamily: fonts.body, fontSize: 13, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22 },
  label: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600' },
  caption: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  mono: { fontFamily: fonts.mono, fontSize: 13 },
});

/** True inside the app shell, which already handles the top safe area. */
export const InShell = createContext(false);

/** Scrollable, centred page with a max width so it reads well on desktop web. */
export function Screen({
  children,
  header,
  scroll = true,
  maxWidth = MAX_WIDTH,
}: PropsWithChildren<{ header?: ReactNode; scroll?: boolean; maxWidth?: number }>) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const inShell = useContext(InShell);
  const inner = (
    <View style={[styles.screenInner, { maxWidth, paddingTop: (inShell ? 0 : insets.top) + space.xl }]}>
      {header}
      {children}
    </View>
  );
  return (
    <View style={[styles.flex, { backgroundColor: p.bg }]}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {inner}
        </ScrollView>
      ) : (
        inner
      )}
    </View>
  );
}

export function PageHeader({
  eyebrow,
  title,
  right,
  back,
}: {
  eyebrow?: string;
  title: string;
  right?: ReactNode;
  /** shows "‹ label" above the title that goes back (or to `back.href` when opened directly) */
  back?: { label: string; onPress: () => void };
}) {
  const p = usePalette();
  return (
    <View style={styles.pageHeader}>
      <View style={styles.flex}>
        {back ? (
          <Pressable accessibilityRole="link" onPress={back.onPress} hitSlop={8} style={styles.back}>
            <Icon name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }} size={16} color={p.accent} />
            <Text variant="label" color={p.accent}>
              {back.label}
            </Text>
          </Pressable>
        ) : null}
        {eyebrow ? (
          <Text variant="heading" color={p.textMuted}>
            {eyebrow}
          </Text>
        ) : null}
        <Text variant="display">{title}</Text>
      </View>
      {right}
    </View>
  );
}

export function Section({
  title,
  count,
  action,
  tone,
  accent,
  subtitle,
  children,
}: PropsWithChildren<{
  title: string;
  count?: number;
  action?: ReactNode;
  tone?: 'warn';
  /** draws the section as its own tinted box with this colour on the left edge */
  accent?: string;
  subtitle?: string;
}>) {
  const p = usePalette();
  if (accent) {
    return (
      <View style={[styles.box, { borderColor: p.border, backgroundColor: `${accent}12` }]}>
        <View style={styles.sectionHeader}>
          <View style={styles.boxTitle}>
            <View style={[styles.boxDot, { backgroundColor: accent }]} />
            <Text variant="heading" color={accent}>
              {title}
            </Text>
            {count !== undefined ? (
              <View style={[styles.boxCount, { backgroundColor: `${accent}26` }]}>
                <Text variant="caption" color={accent} style={{ fontWeight: '700' }}>
                  {count}
                </Text>
              </View>
            ) : null}
          </View>
          {action}
        </View>
        {subtitle ? (
          <Text variant="caption" color={p.textMuted} style={styles.boxSubtitle}>
            {subtitle}
          </Text>
        ) : null}
        <View style={styles.sectionBody}>{children}</View>
      </View>
    );
  }
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text variant="heading" color={tone === 'warn' ? p.warn : p.textMuted}>
          {title}
          {count !== undefined ? `  ${count}` : ''}
        </Text>
        {action}
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

export function Card({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const p = usePalette();
  return <View style={[styles.card, { backgroundColor: p.surface, borderColor: p.border }, style]}>{children}</View>;
}

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  loading,
  small,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress?: () => void;
  kind?: ButtonKind;
  icon?: SymbolName;
  disabled?: boolean;
  loading?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  /** when the title alone doesn't say which thing it acts on */
  accessibilityLabel?: string;
}) {
  const p = usePalette();
  const colors = buttonColors(p, kind);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: colors.bg, borderColor: colors.border },
        (pressed || disabled) && { opacity: disabled ? 0.45 : 0.8 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={colors.fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={small ? 14 : 16} color={colors.fg} /> : null}
          <Text variant="label" color={colors.fg} style={small && { fontSize: 13 }}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

function buttonColors(p: Palette, kind: ButtonKind) {
  switch (kind) {
    case 'primary':
      return { bg: p.accent, fg: p.onAccent, border: p.accent };
    case 'secondary':
      return { bg: p.surface, fg: p.text, border: p.border };
    case 'danger':
      return { bg: 'transparent', fg: p.danger, border: p.border };
    case 'ghost':
      return { bg: 'transparent', fg: p.accent, border: 'transparent' };
  }
}

/** Five pips, filled up to `value`. */
export function EffortPips({ value, size = 6 }: { value: number; size?: number }) {
  const p = usePalette();
  return (
    <View style={styles.pips} accessibilityLabel={`Effort ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <View
          key={i}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: i <= value ? p.text : p.textFaint,
            opacity: i <= value ? 1 : 0.35,
          }}
        />
      ))}
    </View>
  );
}

export function Avatar({ member, size = 22 }: { member?: Member; size?: number }) {
  if (!member) return null;
  return (
    <View
      accessibilityLabel={member.display_name}
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: member.color }]}>
      <RNText style={{ color: '#fff', fontSize: size * 0.5, fontWeight: '700', fontFamily: fonts.body }}>
        {member.display_name.slice(0, 1).toUpperCase()}
      </RNText>
    </View>
  );
}

/** Who has a task: avatar + "You" / name (+ day). Optional ✕ to hand it back. */
export function OwnerTag({ member, label, onRemove }: { member: Member; label: string; onRemove?: () => void }) {
  const p = usePalette();
  return (
    <View style={[styles.ownerTag, { borderColor: member.color }]}>
      <Avatar member={member} size={18} />
      <Text variant="caption" color={p.text} style={styles.ownerText} numberOfLines={1}>
        {label}
      </Text>
      {onRemove ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Give back`} hitSlop={8} onPress={onRemove}>
          <Icon name={{ ios: 'xmark', android: 'close', web: 'close' }} size={12} color={p.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  /** `badge` shows a small count next to the label (hidden when 0) */
  options: { value: T; label: string; badge?: number }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const p = usePalette();
  return (
    <View style={[styles.segmented, { backgroundColor: p.surfaceAlt }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            accessibilityLabel={o.badge ? `${o.label}, ${o.badge} left` : o.label}
            style={[styles.segment, active && { backgroundColor: p.surface, borderColor: p.border }]}>
            <Text variant="caption" color={active ? p.text : p.textMuted} style={{ fontWeight: '600' }}>
              {o.label}
            </Text>
            {o.badge ? (
              <View style={[styles.segmentBadge, { backgroundColor: p.accent }]}>
                <Text variant="caption" color={p.onAccent} style={styles.segmentBadgeText}>
                  {o.badge}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Wrapping row of selectable chips. */
export function ChipGroup<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const p = usePalette();
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[
              styles.chip,
              { borderColor: active ? p.accent : p.border, backgroundColor: active ? p.accentSoft : p.surface },
            ]}>
            <Text variant="caption" color={active ? p.accent : p.text} style={{ fontWeight: '600' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const p = usePalette();
  return (
    <View style={styles.field}>
      <Text variant="caption" color={p.textMuted} style={{ fontWeight: '600' }}>
        {label}
      </Text>
      <TextInput
        placeholderTextColor={p.textFaint}
        {...props}
        style={[
          styles.input,
          { color: p.text, backgroundColor: p.surface, borderColor: p.border },
          props.multiline && { minHeight: 72, textAlignVertical: 'top' },
          props.style,
        ]}
      />
      {hint ? (
        <Text variant="caption" color={p.textFaint}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function FormRow({ label, hint, children }: PropsWithChildren<{ label: string; hint?: string }>) {
  const p = usePalette();
  return (
    <View style={styles.field}>
      <Text variant="caption" color={p.textMuted} style={{ fontWeight: '600' }}>
        {label}
      </Text>
      {children}
      {hint ? (
        <Text variant="caption" color={p.textFaint}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function ToggleRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const p = usePalette();
  return (
    <View style={styles.toggleRow}>
      <View style={styles.flex}>
        <Text variant="label">{label}</Text>
        {hint ? (
          <Text variant="caption" color={p.textMuted}>
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: p.accent, false: p.border }} />
    </View>
  );
}

export function Empty({ title, body }: { title: string; body?: string }) {
  const p = usePalette();
  return (
    <View style={[styles.empty, { borderColor: p.border }]}>
      <Text variant="label" color={p.textMuted}>
        {title}
      </Text>
      {body ? (
        <Text variant="caption" color={p.textFaint} style={{ textAlign: 'center' }}>
          {body}
        </Text>
      ) : null}
    </View>
  );
}

export function Banner({
  tone = 'info',
  title,
  body,
  action,
}: {
  tone?: 'info' | 'warn' | 'error';
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  const p = usePalette();
  const bg = tone === 'info' ? p.accentSoft : tone === 'warn' ? p.warnSoft : p.warnSoft;
  const fg = tone === 'info' ? p.accent : tone === 'warn' ? p.warn : p.danger;
  return (
    <View style={[styles.banner, { backgroundColor: bg }]}>
      <View style={styles.flex}>
        <Text variant="label" color={fg}>
          {title}
        </Text>
        {body ? (
          <Text variant="caption" color={p.text}>
            {body}
          </Text>
        ) : null}
      </View>
      {action}
    </View>
  );
}

const PLUS: SymbolName = { ios: 'plus', android: 'add', web: 'add' };

/** Floating round action button, bottom-right, above the safe area. */
export function Fab({ label, icon = PLUS, onPress }: { label: string; icon?: SymbolName; onPress: () => void }) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed, hovered }) => [
        styles.fab,
        { backgroundColor: p.accent, bottom: insets.bottom + space.xl },
        (pressed || hovered) && { transform: [{ scale: pressed ? 0.94 : 1.04 }] },
      ]}>
      <Icon name={icon} size={26} color={p.onAccent} />
    </Pressable>
  );
}

export type FabAction = { label: string; icon: SymbolName; onPress: () => void };

/** A + (or another icon) that opens a short list of actions above it; tap outside or the × to close. */
export function FabMenu({ label, icon = PLUS, actions }: { label: string; icon?: SymbolName; actions: FabAction[] }) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const bottom = insets.bottom + space.xl;
  return (
    <>
      {open ? (
        <Pressable
          accessibilityLabel="Close menu"
          onPress={() => setOpen(false)}
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.18)' }]}
        />
      ) : null}
      {open ? (
        <View style={[styles.fabMenu, { bottom: bottom + 56 + space.md }]}>
          {actions.map((a) => (
            <Pressable
              key={a.label}
              accessibilityRole="button"
              onPress={() => {
                setOpen(false);
                a.onPress();
              }}
              style={({ pressed }) => [
                styles.fabItem,
                { backgroundColor: p.surface, borderColor: p.border },
                pressed && { opacity: 0.7 },
              ]}>
              <Text variant="label">{a.label}</Text>
              <Icon name={a.icon} size={18} color={p.accent} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? 'Close menu' : label}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed, hovered }) => [
          styles.fab,
          { backgroundColor: p.accent, bottom },
          (pressed || hovered) && { transform: [{ scale: pressed ? 0.94 : 1.04 }] },
        ]}>
        <Icon
          name={open ? { ios: 'xmark', android: 'close', web: 'close' } : icon}
          size={26}
          color={p.onAccent}
        />
      </Pressable>
    </>
  );
}

export function Loading() {
  const p = usePalette();
  return (
    <View style={[styles.center, { backgroundColor: p.bg }]}>
      <ActivityIndicator color={p.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { flexGrow: 1, alignItems: 'center' },
  screenInner: { width: '100%', paddingHorizontal: space.lg, paddingBottom: 112, gap: space.xl },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, marginBottom: space.sm, alignSelf: 'flex-start' },
  pageHeader: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  section: { gap: space.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 },
  sectionBody: { gap: space.sm },
  box: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  boxTitle: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  boxDot: { width: 8, height: 8, borderRadius: 4 },
  boxCount: { borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1 },
  boxSubtitle: { marginTop: -4 },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.md },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  buttonSmall: { paddingVertical: 6, paddingHorizontal: space.md, borderRadius: radius.sm },
  pips: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  ownerTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingLeft: 3,
    paddingRight: space.sm,
    paddingVertical: 3,
    maxWidth: 170,
  },
  ownerText: { fontWeight: '600', flexShrink: 1 },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: 3, gap: 3 },
  segmentBadge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  segmentBadgeText: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
  segment: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { paddingVertical: 7, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1 },
  field: { gap: 6 },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    fontSize: 16,
    fontFamily: fonts.body,
  },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  empty: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
    padding: space.xl,
    alignItems: 'center',
    gap: space.xs,
  },
  fabMenu: { position: 'absolute', right: space.xl, alignItems: 'flex-end', gap: space.sm },
  fabItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  fab: {
    position: 'absolute',
    right: space.xl,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.lg, padding: space.lg },
});
