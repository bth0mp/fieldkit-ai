import React, { useEffect, useMemo } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator, type BottomTabBarButtonProps } from '@react-navigation/bottom-tabs';
import { Easing, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import Icon from 'react-native-vector-icons/Feather';
import { SpotlightTourProvider } from 'react-native-spotlight-tour';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { triggerHaptic } from '../utils/haptics';
import { useAppStore } from '../stores';
import { createSpotlightSteps } from '../components/onboarding/spotlightConfig';
import {
  OnboardingScreen,
  ModelDownloadScreen,
  HomeScreen,
  ModelsScreen,
  ChatScreen,
  SettingsScreen,
  KitScreen,
  ProjectsScreen,
  ChatsListScreen,
  ProjectDetailScreen,
  ProjectEditScreen,
  ProjectChatsScreen,
  KnowledgeBaseScreen,
  GuideLibraryScreen,
  KiwixFilesScreen,
  QuickReferenceScreen,
  ModelGuideScreen,
  HomeSearchScreen,
  ChecklistsScreen,
  CalculatorsScreen,
  FirstAidScreen,
  CompassScreen,
  SignalScreen,
  EditHomeScreen,
  DocumentPreviewScreen,
  GuidePageScreen,
  DownloadManagerScreen,
  ModelSettingsScreen,
  DeviceInfoScreen,
  StorageSettingsScreen,
  SecuritySettingsScreen,
  GalleryScreen,
  RemoteServersScreen,
  AboutScreen,
  OpenSourceLicensesScreen,
  ToolsScreen,
} from '../screens';
import {
  RootStackParamList,
  MainTabParamList,
} from './types';
import { NewChatTabButton } from './NewChatTabButton';

const RootStack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

// The New chat place has no screen of its own; its button opens a chat, or the Models screen when no model is in use.
const NoScreen: React.FC = () => null;
const renderNewChatButton = (props: BottomTabBarButtonProps) => <NewChatTabButton {...props} />;

// Animated tab icon with scale spring on focus
const TAB_ICON_MAP: Record<string, string> = {
  HomeTab: 'home',
  ChatsTab: 'message-circle',
  KitTab: 'compass',
  SettingsTab: 'settings',
};

const TabBarIcon: React.FC<{ name: string; focused: boolean }> = ({ name, focused }) => {
  const { colors } = useTheme();
  const tabStyles = useThemedStyles(createTabBarStyles);
  const scale = useSharedValue(focused ? 1.1 : 1);

  useEffect(() => {
    scale.value = withSpring(focused ? 1.1 : 1, { damping: 15, stiffness: 150 });

  }, [focused]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <View style={tabStyles.iconContainer}>
      <Animated.View style={animatedStyle}>
        <Icon
          name={TAB_ICON_MAP[name] || 'circle'}
          size={22}
          color={focused ? colors.primary : colors.textMuted}
        />
      </Animated.View>
      {focused && <View style={tabStyles.focusDot} />}
    </View>
  );
};

const createTabBarStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  iconContainer: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  focusDot: {
    position: 'absolute' as const,
    top: -6,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
});

const TAB_FADE = {
  animation: 'timing' as const,
  config: { duration: 80, easing: Easing.out(Easing.quad) },
};

const mainTabsStyles = StyleSheet.create({
  container: { flex: 1 },
});

// Main Tab Navigator
const MainTabs: React.FC = () => {
  const { colors, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 20);
  const tabBarHeight = 60 + bottomInset;

  return (
    <View style={mainTabsStyles.container}>
      <Tab.Navigator
        backBehavior="history"
        screenOptions={({ route }) => ({
          headerShown: false,
          animation: 'fade',
          // The stock fade is 150 ms linear, on top of the screen's own render: tabs felt slow.
          // A short ease-out fade still never pops, but the new tab is there almost at once.
          transitionSpec: TAB_FADE,
          lazy: true,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            borderTopWidth: 1,
            height: tabBarHeight,
            paddingBottom: bottomInset,
            paddingTop: 10,
            ...shadows.medium,
          },
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarIcon: ({ focused }) => (
            <TabBarIcon name={route.name} focused={focused} />
          ),
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '400' as const,
          },
        })}
      >
        <Tab.Screen
          name="HomeTab"
          component={HomeScreen}
          options={{ tabBarLabel: 'Home', tabBarButtonTestID: 'home-tab' }}
          listeners={() => ({
            tabPress: () => { triggerHaptic('selection'); },
          })}
        />
        <Tab.Screen
          name="ChatsTab"
          component={ChatsListScreen}
          options={{ tabBarLabel: 'Chats', tabBarButtonTestID: 'chats-tab' }}
          listeners={() => ({
            tabPress: () => { triggerHaptic('selection'); },
          })}
        />
        <Tab.Screen
          name="NewChatTab"
          component={NoScreen}
          options={{ tabBarButton: renderNewChatButton }}
          listeners={() => ({
            tabPress: (e) => { e.preventDefault(); },
          })}
        />
        <Tab.Screen
          name="KitTab"
          component={KitScreen}
          options={{ tabBarLabel: 'Kit', tabBarButtonTestID: 'kit-tab' }}
          listeners={() => ({
            tabPress: () => { triggerHaptic('selection'); },
          })}
        />
        <Tab.Screen
          name="SettingsTab"
          component={SettingsScreen}
          options={{ tabBarLabel: 'Settings', tabBarButtonTestID: 'settings-tab' }}
          listeners={() => ({
            tabPress: () => { triggerHaptic('selection'); },
          })}
        />
      </Tab.Navigator>
    </View >
  );
};

// Root Navigator — SpotlightTourProvider wraps entire stack so all screens
// (both tab screens and RootStack screens) can use useSpotlightTour()
export const AppNavigator: React.FC = () => {
  const { colors, isDark } = useTheme();
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);
  const steps = useMemo(() => createSpotlightSteps(), []);

  // Once onboarding is done the app always opens on Home. Guides, first aid, calculators and checklists need no
  // model, and Home's Assistant card offers a server or a model download when none is set up. Only the first run
  // goes from onboarding on to the download screen.
  const initialRoute: keyof RootStackParamList = hasCompletedOnboarding ? 'Main' : 'Onboarding';

  return (
    <SpotlightTourProvider
      steps={steps}
      overlayColor="black"
      overlayOpacity={isDark ? 0.78 : 0.62}
      onBackdropPress="stop"
      motion="fade"
      shape={{ type: 'rectangle', padding: 8 }}
    >
      <RootStack.Navigator
        initialRouteName={initialRoute}
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'slide_from_right',
        }}
      >
        <RootStack.Screen name="Onboarding" component={OnboardingScreen} />
        <RootStack.Screen name="ModelDownload" component={ModelDownloadScreen} />
        <RootStack.Screen name="Main" component={MainTabs} />
        <RootStack.Screen name="Chat" component={ChatScreen} />
        <RootStack.Screen name="Models" component={ModelsScreen} />
        <RootStack.Screen name="ModelGuide" component={ModelGuideScreen} />
        <RootStack.Screen name="Projects" component={ProjectsScreen} />
        <RootStack.Screen name="ProjectDetail" component={ProjectDetailScreen} />
        <RootStack.Screen name="ProjectChats" component={ProjectChatsScreen} />
        <RootStack.Screen
          name="ProjectEdit"
          component={ProjectEditScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <RootStack.Screen name="KnowledgeBase" component={KnowledgeBaseScreen} />
        <RootStack.Screen name="GuideLibrary" component={GuideLibraryScreen} />
        <RootStack.Screen name="KiwixFiles" component={KiwixFilesScreen} />
        <RootStack.Screen name="QuickReference" component={QuickReferenceScreen} />
        <RootStack.Screen name="Checklists" component={ChecklistsScreen} />
        <RootStack.Screen name="Calculators" component={CalculatorsScreen} />
        <RootStack.Screen name="FirstAid" component={FirstAidScreen} />
        <RootStack.Screen name="Compass" component={CompassScreen} />
        <RootStack.Screen name="Signal" component={SignalScreen} />
        <RootStack.Screen name="EditHome" component={EditHomeScreen} />
        <RootStack.Screen name="HomeSearch" component={HomeSearchScreen} />
        <RootStack.Screen name="DocumentPreview" component={DocumentPreviewScreen} />
        <RootStack.Screen name="GuidePage" component={GuidePageScreen} />
        <RootStack.Screen name="ModelSettings" component={ModelSettingsScreen} />
        <RootStack.Screen name="RemoteServers" component={RemoteServersScreen} />
        <RootStack.Screen name="DeviceInfo" component={DeviceInfoScreen} />
        <RootStack.Screen name="StorageSettings" component={StorageSettingsScreen} />
        <RootStack.Screen name="SecuritySettings" component={SecuritySettingsScreen} />
        <RootStack.Screen
          name="About"
          component={AboutScreen}
          options={{ headerShown: false }}
        />
        <RootStack.Screen
          name="OpenSourceLicenses"
          component={OpenSourceLicensesScreen}
          options={{ headerShown: false }}
        />
        <RootStack.Screen name="Tools" component={ToolsScreen} />
        <RootStack.Screen
          name="DownloadManager"
          component={DownloadManagerScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <RootStack.Screen
          name="Gallery"
          component={GalleryScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
      </RootStack.Navigator>
    </SpotlightTourProvider>
  );
};
