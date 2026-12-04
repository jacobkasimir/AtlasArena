// Desktop design system (package A). Import from "./ui" (or "../ui"); never import from phone/.
export { GameShell, type GameShellProps } from "./GameShell";
export { TimerBar, type TimerBarProps } from "./TimerBar";
export { ProgressBar, type ProgressBarProps } from "./ProgressBar";
export { AnswerCard, type AnswerCardProps, type AnswerState } from "./AnswerCard";
export { FeedbackBanner, type FeedbackBannerProps, type FeedbackOutcome } from "./FeedbackBanner";
export { ResultsScreen, medalTier, type MedalTier, type ResultsScreenProps } from "./ResultsScreen";
export { AnswerLinkChip, ReviewList, sortMistakesFirst, type ReviewItem, type ReviewListProps } from "./ReviewList";
export { ModeCard, type ModeCardProps } from "./ModeCard";
export { StatGrid, StatTile, type StatTileProps } from "./Stat";
export { StreakBadge, type StreakBadgeProps } from "./StreakBadge";
export { LevelBadge, XpBar, levelFor, levelPercent, levelProgress, xpForLevel, type LevelBadgeProps, type LevelProgress, type XpBarProps } from "./Level";
export { PageTransition } from "./PageTransition";
export { EmptyState, ErrorState, LoadingState, Skeleton, StatusMessage } from "./States";
export { useCountUp, useReducedMotion } from "./motion";
export { formatDuration, gameLabels, percentOf, type GameKey } from "./game-meta";
