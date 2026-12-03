import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Image, ActivityIndicator, PixelRatio, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components';
import { entryOf, useGuideLibraryStore } from '../features/guideLibrary/guideLibraryStore';
import { guideLibraryService } from '../features/guideLibrary/guideLibraryService';
import { renderGuidePage } from '../features/guideLibrary/guidePages';
import type { PageImage } from '../services/pdfExtractor';
import type { RootStackParamList } from '../navigation/types';
import { createStyles as createFirstAidStyles } from './FirstAidScreen.styles';

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  ...createFirstAidStyles(colors, shadows),
  pageArea: { flex: 1, backgroundColor: colors.surface },
  centered: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, padding: SPACING.xl },
  message: { ...TYPOGRAPHY.body, color: colors.textMuted, textAlign: 'center' as const, marginTop: SPACING.md },
  bar: {
    flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const,
    padding: SPACING.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background,
  },
  pageButton: { minWidth: 44, minHeight: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
  pageLabel: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, textAlign: 'center' as const },
});

/**
 * One page of a downloaded guide, opened from a chat chip at the page it cites. The page is drawn on the phone;
 * the whole guide still opens in the phone's PDF viewer from here.
 */
export const GuidePageScreen: React.FC = () => {
  const navigation = useNavigation();
  const { guideId, page: startPage } = useRoute<RouteProp<RootStackParamList, 'GuidePage'>>().params;
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const entry = useGuideLibraryStore(s => entryOf(s, guideId));
  const pages = entry?.pages ?? startPage;
  const [page, setPage] = useState(startPage);
  const [image, setImage] = useState<PageImage | null>(null);
  const [failed, setFailed] = useState(false);
  const { width } = useWindowDimensions();
  const pixelWidth = Math.round(width * PixelRatio.get());

  useEffect(() => {
    let current = true;
    setImage(null);
    setFailed(false);
    renderGuidePage(guideId, page, pixelWidth)
      .then(drawn => { if (current) setImage(drawn); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [guideId, page, pixelWidth]);

  const turn = (to: number) => { if (to >= 1 && to <= pages) setPage(to); };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerButton}
          accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">{entry?.title ?? 'Guide'}</Text>
        <View style={styles.headerButton} />
      </View>
      <View style={styles.pageArea}>
        {image ? (
          <ScrollView>
            <Image testID="guide-page-image" source={{ uri: image.uri }} accessibilityLabel={`Page ${page}`}
              style={{ width, aspectRatio: image.width / image.height }} />
          </ScrollView>
        ) : (
          <View style={styles.centered}>
            {failed ? (
              <>
                <Icon name="alert-circle" size={32} color={colors.textMuted} />
                <Text style={styles.message}>This page could not be shown. Open the full guide instead.</Text>
              </>
            ) : <ActivityIndicator color={colors.primary} />}
          </View>
        )}
      </View>
      <View style={styles.bar}>
        <TouchableOpacity style={styles.pageButton} onPress={() => turn(page - 1)} disabled={page <= 1}
          accessibilityRole="button" accessibilityLabel="Previous page">
          <Icon name="chevron-left" size={24} color={page <= 1 ? colors.textMuted : colors.text} />
        </TouchableOpacity>
        <View>
          <Text style={styles.pageLabel}>{`Page ${page} of ${pages}`}</Text>
          <Button title="Open full guide" variant="ghost" size="small" onPress={() => { guideLibraryService.open(guideId); }} />
        </View>
        <TouchableOpacity style={styles.pageButton} onPress={() => turn(page + 1)} disabled={page >= pages}
          accessibilityRole="button" accessibilityLabel="Next page">
          <Icon name="chevron-right" size={24} color={page >= pages ? colors.textMuted : colors.text} />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};
