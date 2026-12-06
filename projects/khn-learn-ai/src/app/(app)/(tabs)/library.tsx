import { SUBJECT_IDS } from '@shared/contracts';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { CourseCard } from '@/components/learning/CourseCard';
import { StatusBanners } from '@/components/learning/StatusBanners';
import { Banner, Chip, EmptyState, Screen, SectionHeader, Skeleton, Text, TextField } from '@/components/ui';
import { ageFromBirthYear, courseFitsAge } from '@/domain/age';
import { useCourses } from '@/hooks/queries';
import { useAppSession, useLearner } from '@/providers/SessionProvider';
import { refreshCatalogue } from '@/services/catalogue';
import { radii, spacing } from '@/theme/tokens';

export default function LibraryScreen() {
  const { t } = useTranslation();
  const learner = useLearner();
  const { isChildMode } = useAppSession();
  const [subject, setSubject] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [remoteFailed, setRemoteFailed] = useState(false);
  const courses = useCourses(learner.id, subject, search.trim() || undefined);

  const { mine, catalog } = useMemo(() => {
    const age = learner.birthYear > 0 ? ageFromBirthYear(learner.birthYear) : null;
    // Child profiles only see courses made for their age.
    const list = (courses.data ?? []).filter((c) => !isChildMode || courseFitsAge(c, age));
    return { mine: list.filter((c) => c.source !== 'official'), catalog: list.filter((c) => c.source === 'official') };
  }, [courses.data, isChildMode, learner.birthYear]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      setRemoteFailed(!(await refreshCatalogue()));
    } catch {
      setRemoteFailed(true);
    } finally {
      setRefreshing(false);
      void courses.refetch();
    }
  };

  return (
    <Screen insetTop refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Text variant="title1" accessibilityRole="header">
        {t('library.title')}
      </Text>
      <StatusBanners />
      <TextField
        label={t('common.search')}
        placeholder={t('library.searchPlaceholder')}
        value={search}
        onChangeText={setSearch}
        icon="search"
        returnKeyType="search"
        autoCorrect={false}
        testID="library-search"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label={t('library.allSubjects')} role="radio" selected={subject === null} onPress={() => setSubject(null)} />
        {SUBJECT_IDS.map((id) => (
          <Chip key={id} label={t(`subjects.${id}`)} role="radio" selected={subject === id} onPress={() => setSubject(id)} />
        ))}
      </ScrollView>
      {remoteFailed ? <Banner tone="warning" message={t('library.remoteUnavailable')} /> : null}

      {courses.isPending ? (
        <View style={styles.list}>
          <Skeleton height={150} radius={radii.lg} />
          <Skeleton height={150} radius={radii.lg} />
        </View>
      ) : mine.length + catalog.length === 0 ? (
        <EmptyState icon="search-outline" title={t('library.empty')} />
      ) : (
        <>
          {mine.length > 0 ? (
            <>
              <SectionHeader title={t('library.myCourses')} />
              <View style={styles.list}>
                {mine.map((c) => (
                  <CourseCard key={c.id} course={c} onPress={() => router.push(`/course/${c.id}`)} />
                ))}
              </View>
            </>
          ) : null}
          <SectionHeader title={t('library.catalog')} />
          <View style={styles.list}>
            {catalog.map((c) => (
              <CourseCard key={c.id} course={c} onPress={() => router.push(`/course/${c.id}`)} />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { gap: spacing.sm, paddingRight: spacing.lg },
  list: { gap: spacing.md },
});
