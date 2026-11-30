// Statistics page (/statistics): level and XP, quiz and game statistics, personal bests, countries discovered,
// the daily streak and "How XP works" (/statistics#xp-rules).
import { Statistics } from "./Statistics";
import "./styles/progress.css";

export default function StatisticsPage() {
  return (
    <div className="progress-page statistics-page">
      <header className="ui-page-head">
        <p className="eyebrow">Statistics</p>
        <h1 className="heading" tabIndex={-1}>
          Your progress
        </h1>
        <p className="muted max-w-2xl">Your level, rounds, accuracy and personal bests from every game you finished.</p>
      </header>
      <Statistics />
    </div>
  );
}
