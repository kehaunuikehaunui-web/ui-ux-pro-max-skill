import { SCHOOL_LEVELS, type SchoolLevel } from '@shared/contracts';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Chip, ProgressBar, Screen, Text, TextField } from '@/components/ui';
import { getDb } from '@/db/client';
import { ensureGuestLearner, updateLearnerLocal } from '@/db/people';
import { ageFromBirthYear, canOwnAccount, defaultLevelForAge, isValidBirthYear } from '@/domain/age';
import { DAILY_GOAL_OPTIONS, type DailyGoalKey } from '@/domain/gamification';
import { supabase } from '@/lib/supabase';
import { useAppSession } from '@/providers/SessionProvider';
import { userMessage } from '@/services/errors';
import { scheduleSync, syncNow } from '@/services/sync';
import { useSession } from '@/stores/session';
import { spacing } from '@/theme/tokens';

const GOALS = ['school', 'exam', 'language', 'coding', 'career', 'curiosity'] as const;
type Goal = (typeof GOALS)[number];
const GOAL_SUBJECTS: Partial<Record<Goal, string>> = { language: 'langues', coding: 'programmation', career: 'professionnel' };
type Who = 'me' | 'child' | 'both';
type Step = 'identity' | 'level' | 'goals' | 'daily';

export default function OnboardingScreen() {
  const { t } = useTranslation();
  const { learner, isGuest, refreshLearners } = useAppSession();
  const userId = useSession((s) => s.userId);
  const needsBirthYear = !isGuest && !learner;

  const steps: Step[] = ['identity', 'level', 'goals', 'daily'];
  const [index, setIndex] = useState(0);
  const step = steps[index];

  const [name, setName] = useState(learner?.displayName ?? '');
  const [birthYear, setBirthYear] = useState('');
  const [who, setWho] = useState<Who>('me');
  // The learner's level, else one suggested from the age, until the user picks one.
  const [chosenLevel, setLevel] = useState<SchoolLevel | null>(null);
  const level: SchoolLevel =
    chosenLevel ?? learner?.level ?? (learner && learner.birthYear > 0 ? defaultLevelForAge(ageFromBirthYear(learner.birthYear)) : 'college');
  const [goals, setGoals] = useState<Goal[]>([]);
  const [daily, setDaily] = useState<DailyGoalKey>('regular');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canContinue = useMemo(() => {
    if (step === 'identity') {
      if (isGuest) return name.trim().length > 0;
      if (needsBirthYear) return birthYear.length === 4;
      return true;
    }
    if (step === 'goals') return goals.length > 0;
    return true;
  }, [step, isGuest, name, needsBirthYear, birthYear, goals]);

  /** Account created without a birth year: completing it creates the own profile (server trigger). */
  const saveBirthYear = async (): Promise<boolean> => {
    const year = Number(birthYear);
    if (!isValidBirthYear(year)) {
      setError(t('auth.birthYearInvalid'));
      return false;
    }
    if (!canOwnAccount(year)) {
      setError(t('auth.under15'));
      return false;
    }
    if (!supabase || !userId) return false;
    const { error: updateError } = await supabase.from('profiles').update({ birth_year: year }).eq('id', userId);
    if (updateError) throw updateError;
    await syncNow();
    await refreshLearners();
    setLevel(defaultLevelForAge(ageFromBirthYear(year)));
    return true;
  };

  const next = async () => {
    setError(null);
    if (index < steps.length - 1) {
      if (step === 'identity' && needsBirthYear) {
        setBusy(true);
        try {
          if (!(await saveBirthYear())) return;
        } catch (e) {
          setError(userMessage(e, t));
          return;
        } finally {
          setBusy(false);
        }
      }
      setIndex(index + 1);
      return;
    }
    setBusy(true);
    try {
      const db = getDb();
      const target = learner ?? (isGuest ? await ensureGuestLearner(db, { displayName: name.trim(), birthYear: 0, level }) : null);
      if (!target) throw new Error('no_learner');
      const subjects = goals.map((g) => GOAL_SUBJECTS[g]).filter((s): s is string => !!s);
      await updateLearnerLocal(db, target.id, {
        displayName: isGuest ? name.trim().slice(0, 40) : target.displayName,
        level,
        goals,
        subjects,
        dailyGoalXp: DAILY_GOAL_OPTIONS[daily],
        onboarded: true,
      });
      useSession.getState().setActiveLearner(target.id);
      if (!isGuest && (who === 'child' || who === 'both')) useSession.getState().setPendingAction('addChild');
      if (!isGuest) scheduleSync(0);
      await refreshLearners();
    } catch (e) {
      setError(userMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  const toggleGoal = (g: Goal) => setGoals((list) => (list.includes(g) ? list.filter((x) => x !== g) : [...list, g]));

  return (
    <Screen
      insetTop
      footer={
        <View style={styles.footer}>
          {index > 0 ? <Button label={t('common.back')} variant="secondary" onPress={() => setIndex(index - 1)} style={styles.flex} /> : null}
          <Button
            label={index === steps.length - 1 ? t('onboarding.finish') : t('common.continue')}
            onPress={next}
            disabled={!canContinue}
            loading={busy}
            style={styles.flex}
            testID="onboarding-next"
          />
        </View>
      }
    >
      <View style={styles.header}>
        <Text variant="caption" color="textSecondary">
          {t('onboarding.step', { current: index + 1, total: steps.length })}
        </Text>
        <ProgressBar value={(index + 1) / steps.length} accessibilityLabel={t('onboarding.step', { current: index + 1, total: steps.length })} />
        <Text variant="title1" accessibilityRole="header">
          {step === 'identity'
            ? isGuest || needsBirthYear
              ? t('onboarding.title')
              : t('onboarding.whoTitle')
            : step === 'level'
              ? t('onboarding.levelTitle')
              : step === 'goals'
                ? t('onboarding.goalsTitle')
                : t('onboarding.dailyTitle')}
        </Text>
      </View>

      {error ? <Banner tone="danger" message={error} /> : null}

      {step === 'identity' && isGuest ? (
        <TextField label={t('auth.displayName')} value={name} onChangeText={setName} maxLength={40} autoComplete="given-name" icon="person-outline" testID="onboarding-name" />
      ) : null}
      {step === 'identity' && needsBirthYear ? (
        <TextField
          label={t('auth.birthYear')}
          helper={t('auth.birthYearHint')}
          value={birthYear}
          onChangeText={(v) => setBirthYear(v.replace(/\D/g, '').slice(0, 4))}
          keyboardType="number-pad"
          maxLength={4}
          icon="calendar-outline"
        />
      ) : null}
      {step === 'identity' && !isGuest && !needsBirthYear ? (
        <View style={styles.options} accessibilityRole="radiogroup">
          {(['me', 'child', 'both'] as const).map((w) => (
            <Chip
              key={w}
              role="radio"
              label={t(w === 'me' ? 'onboarding.whoMe' : w === 'child' ? 'onboarding.whoChild' : 'onboarding.whoBoth')}
              icon={w === 'me' ? 'person-outline' : w === 'child' ? 'happy-outline' : 'people-outline'}
              selected={who === w}
              onPress={() => setWho(w)}
            />
          ))}
        </View>
      ) : null}

      {step === 'level' ? (
        <View style={styles.options} accessibilityRole="radiogroup">
          {SCHOOL_LEVELS.map((l) => (
            <Chip key={l} role="radio" label={t(`levels.${l}`)} selected={level === l} onPress={() => setLevel(l)} />
          ))}
        </View>
      ) : null}

      {step === 'goals' ? (
        <View style={styles.options}>
          {GOALS.map((g) => (
            <Chip key={g} role="checkbox" label={t(`goals.${g}`)} selected={goals.includes(g)} onPress={() => toggleGoal(g)} />
          ))}
        </View>
      ) : null}

      {step === 'daily' ? (
        <>
          <View style={styles.options} accessibilityRole="radiogroup">
            {(Object.keys(DAILY_GOAL_OPTIONS) as DailyGoalKey[]).map((k) => (
              <Chip key={k} role="radio" label={t(`dailyGoals.${k}`)} selected={daily === k} onPress={() => setDaily(k)} />
            ))}
          </View>
          <Text color="textSecondary">{t('onboarding.dailyHint')}</Text>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  footer: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
