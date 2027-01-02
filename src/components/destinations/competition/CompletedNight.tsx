import type { RecapNight } from "@/lib/recap";
import s from "./Recap.module.css";

const number = (n:number) => n.toLocaleString("en-US");
const signed = (n:number) => (n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(2);

export default function CompletedNight({night}:{night:RecapNight}) {
  const {recap,standings,settings,games} = night;
  const {players,lanes,high,improvement,margin} = recap;
  const records = players.filter(p=>p.record);
  const names = (rows:typeof players)=>rows.map(p=>p.displayName).join(" · ");
  const winner = standings.winner;
  return <article className={s.box}>
    <dl className={s.stats}>
      <div><dt>Bowlers</dt><dd>{players.length}</dd></div>
      <div><dt>Games</dt><dd>{games.length}</dd></div>
      <div><dt>Raw pins</dt><dd>{number(recap.total)}</dd></div>
      <div><dt>Average</dt><dd>{recap.average.toFixed(2)}</dd></div>
    </dl>
    <h2>Night highlights</h2>
    <div className={s.leaders}>
      <div><span>High game</span><b>{high}</b>{names(players.filter(p=>p.high===high))}</div>
      <div><span>Top average</span><b>{players[0].average.toFixed(2)}</b>
        {names(players.filter(p=>p.average===players[0].average))}</div>
    </div>
    {improvement>0 && <div className={s.feature}>
      <span>Above career average</span><b>{signed(improvement)}</b>
      {names(players.filter(p=>p.delta===improvement))}
    </div>}
    {!!records.length && <div className={s.feature}>
      <span>New career highs</span>
      {records.map(p=><div key={p.playerId}><b>{p.high}</b>{p.displayName}</div>)}
    </div>}

    <h2>Individual results</h2>
    <div className={s.scroll} tabIndex={0} role="region" aria-label="Individual results">
      <table aria-label="Raw individual statistics">
        <thead><tr><th>Player</th><th>GP</th><th>Avg</th><th>Best</th><th>Pins</th><th>vs avg</th></tr></thead>
        <tbody>{players.map(p=><tr key={p.playerId}>
          <th scope="row">{p.displayName}</th><td>{p.games}</td><td className={s.glow}>{p.average.toFixed(2)}</td>
          <td>{p.high}</td><td>{p.pins}</td>
          <td className={p.delta && p.delta>0?s.glow:p.delta && p.delta<0?s.down:undefined}>
            {p.delta===null?"—":signed(p.delta)}
          </td>
        </tr>)}</tbody>
      </table>
    </div>
    <h2>Team results · Adjusted pins</h2>
    <div className={s.result}>{!standings.contested?"No contested games":winner?
      `Lane ${winner} wins by ${number(margin)} ${margin===1?"pin":"pins"}`:"Night tied"}</div>
    <small>{settings.bestN ? "Best "+settings.bestN : "All scores"}
      {settings.handicap && ` · Handicap +${settings.handicap[0]} / +${settings.handicap[1]}`}</small>
    <div className={s.leaders}>{lanes.map((lane,i)=><div key={i}>
      <span>Lane {i+1} · {lane.wins} {lane.wins===1?"win":"wins"}</span>
      <b>{standings.contested?number(lane.pins):"—"}</b>{lane.roster.join(" · ")}
    </div>)}</div>
    <div className={s.scroll} tabIndex={0} role="region" aria-label="Adjusted game totals">
      <table aria-label="Team scores">
        <thead><tr><th>Game</th><th>Lane 1</th><th>Lane 2</th><th>Result</th></tr></thead>
        <tbody>{standings.results.map((game,i)=><tr key={i}>
          <th scope="row">{games[i].gameNumber}</th>
          {game.lanes.map((lane,j)=><td key={j} className={game.winner===j+1?s.glow:undefined}>
            {game.contested?lane.adjusted:"—"}</td>)}
          <td>{!game.contested?"Uncontested":game.winner?"Lane "+game.winner:"Tie"}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <h2>Raw scores</h2>
    <div className={s.scroll} tabIndex={0} role="region" aria-label="Raw game scores">
      <table aria-label="Individual game scores">
        <thead><tr><th>Player</th>{games.map(g=><th key={g.gameNumber}>G{g.gameNumber}</th>)}</tr></thead>
        <tbody>{players.map(p=><tr key={p.playerId}><th scope="row">{p.displayName}</th>
          {p.scores.map((score,i)=><td key={i} className={score===high?s.glow:undefined}>{score??"—"}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </article>;
}
