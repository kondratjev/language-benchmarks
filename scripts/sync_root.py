import json, statistics
from pathlib import Path

rw = json.load(open("realworld/results/raw.json"))
d = rw["languages"]
L = rw["meta"]["languages"]
mraw = json.load(open("micro/results/raw.json"))
med = mraw["compute"]["median_ms"]
hf = mraw["hyperfine"]["results"]
ML = [e["id"] for e in json.load(open("langs.json"))["langs"]]
_REG = {e["id"]: e for e in json.load(open("langs.json"))["langs"]}
D = {lid: _REG[lid]["name"] for lid in _REG}


def num(v):
    return f"{v:,.0f}".replace(",", " ")


def kf(v):
    return f"{v / 1000:.1f}k" if v >= 1000 else (f"{v:.1f}" if v < 100 else f"{v:.0f}")


def e(l, sc):
    return d[l]["endpoints"][sc]


def m(l, sc):
    return e(l, sc)["median"]


def pkfmt(l, sc):
    v = m(l, sc).get("peak_anon_mib")
    return f"{v:.1f}" if v is not None else "—"


def err_phrase(sc):
    tot = sum(m(l, sc).get("errors", 0) or 0 for l in L)
    return "0 ошибок" if tot == 0 else f"ошибки: {int(tot)} суммарно"


def err_phrase_lang(l):
    tot = sum(
        (ep.get("median", {}).get("errors", 0) or 0)
        for ep in d[l].get("endpoints", {}).values()
    )
    return "0 ошибок" if tot == 0 else f"ошибки: {int(tot)} суммарно"


def sw1000(l):
    row = next((r for r in d[l].get("sweep", []) if r.get("concurrency") == 1000), None)
    return row or {"rps": 0, "p99_ms": 0, "peak_anon_mib": 0, "cpu_ms_per_req": 0}


def rps(l, sc):
    return m(l, sc)["rps"]


def order(sc):
    return sorted(L, key=lambda l: -rps(l, sc))


def deg(l):
    rd = e(l, "mixed")["routes"]["read"]
    iso = m(l, "db_read")["p99_ms"]
    return rd["p99_ms"] / iso if iso else 0


def micro_best(b):
    return min((med[f"{l}:{b}"], l) for l in ML)


def micro_checksum(bench):
    vals = {}
    for l in ML:
        sset = set()
        for run in mraw["compute"]["raw"].get(l, []):
            for row in run:
                if row.get("bench") == bench:
                    sset.add(str(row.get("checksum")))
        vals[l] = sset
    allv = set().union(*vals.values()) if vals else set()
    ok = len(allv) == 1 and all(len(v) == 1 for v in vals.values())
    return ok, (next(iter(allv)) if len(allv) == 1 else None)


def micro_list(b):
    return ", ".join(
        f"{D[l]} {med[f'{l}:{b}']:.1f}"
        for _, l in sorted((med[f"{l}:{b}"], l) for l in ML)
    )


def hf_stats(name):
    found = [r for r in hf if r.get("name") == name]
    if not found:
        return 0, 0, 0, 0
    x = found[0]
    ms = x.get("measurements", [])
    walls = [
        y["time_wall_clock"]["value"]
        for y in ms
        if y.get("time_wall_clock") and y["time_wall_clock"].get("value") is not None
    ]
    cpus = [
        y["time_cpu"]["value"]
        for y in ms
        if y.get("time_cpu") and y["time_cpu"].get("value") is not None
    ]
    rsss = [
        y["memory_peak_resident"]["value"]
        for y in ms
        if y.get("memory_peak_resident")
        and y["memory_peak_resident"].get("value") is not None
    ]
    return (
        statistics.mean(walls) if walls else 0,
        max(rsss) / 1048576 if rsss else 0,
        statistics.mean(cpus) if cpus else 0,
        statistics.pstdev(walls) if len(walls) > 1 else 0,
    )


H = {l: hf_stats(l) for l in ML}


def build(lang):
    def T(ru, en, el=None, zh=None, ko=None, ja=None, es=None):
        return {
            "en": en,
            "ru": ru,
            "el": el if el is not None else en,
            "zh": zh if zh is not None else en,
            "ko": ko if ko is not None else en,
            "ja": ja if ja is not None else en,
            "es": es if es is not None else en,
        }[lang]

    MS = "мс" if lang == "ru" else "ms"
    SEC = {
        "en": "s",
        "ru": "с",
        "el": "δευτ.",
        "zh": "秒",
        "ko": "초",
        "ja": "秒",
        "es": "s",
    }[lang]

    def err_phrase(sc):
        tot = sum(m(l, sc).get("errors", 0) or 0 for l in L)
        return (
            T(
                "0 ошибок",
                "0 errors",
                "0 σφάλματα",
                "0 个错误",
                "오류 0개",
                "エラー0件",
                "0 errores",
            )
            if tot == 0
            else T(
                f"ошибки: {int(tot)} суммарно",
                f"errors: {int(tot)} in total",
                f"σφάλματα: συνολικά {int(tot)}",
                f"共 {int(tot)} 个错误",
                f"오류: 합계 {int(tot)}개",
                f"エラー: 合計{int(tot)}件",
                f"errores: {int(tot)} en total",
            )
        )

    def err_phrase_lang(l):
        tot = sum(
            (ep.get("median", {}).get("errors", 0) or 0)
            for ep in d[l].get("endpoints", {}).values()
        )
        return (
            T(
                "0 ошибок",
                "0 errors",
                "0 σφάλματα",
                "0 个错误",
                "오류 0개",
                "エラー0件",
                "0 errores",
            )
            if tot == 0
            else T(
                f"ошибки: {int(tot)} суммарно",
                f"errors: {int(tot)} in total",
                f"σφάλματα: συνολικά {int(tot)}",
                f"共 {int(tot)} 个错误",
                f"오류: 합계 {int(tot)}개",
                f"エラー: 合計{int(tot)}件",
                f"errores: {int(tot)} en total",
            )
        )

    obs = []

    def top(sc, k=1):
        return ", ".join(D[l] for l in order(sc)[:k])

    def bot(sc, k=1):
        return ", ".join(D[l] for l in order(sc)[-k:])

    def mb(b):
        return D[micro_best(b)[1]]

    def noerr(sc):
        tot = sum(m(l, sc).get("errors", 0) or 0 for l in L)
        return (
            T(
                "ошибок нет",
                "no errors",
                "κανένα σφάλμα",
                "无错误",
                "오류 없음",
                "エラーなし",
                "sin errores",
            )
            if tot == 0
            else T(
                "есть ошибки, точные числа в отчёте",
                "errors occurred, exact figures are in the report",
                "παρουσιάστηκαν σφάλματα, οι ακριβείς αριθμοί βρίσκονται στην αναφορά",
                "出现错误，确切数字见报告",
                "오류가 발생했으며 정확한 수치는 리포트에 있습니다",
                "エラーが発生し、正確な数値はレポートにあります",
                "ocurrieron errores; las cifras exactas están en el informe",
            )
        )

    # 1 I/O
    dr = order("db_read")
    dw = order("db_write")
    sw = sorted(L, key=lambda l: -sw1000(l)["rps"])
    obs.append(
        T(
            f"- Компилируемые стеки и JS-рантаймы идут близко на чтении из БД. В `db_read` лидирует {D[dr[0]]}, дальше идут {', '.join(D[l] for l in dr[1:4])}. В `db_write` лидирует {D[dw[0]]}. На высокой конкурентности в sweep впереди Bun JIT и Bun AOT. В `upload` лидирует {top('upload')}, за ним {D[order('upload')[1]]} и {D[order('upload')[2]]}. Точные числа: `index.html` и таблицы ниже.",
            f"- Compiled stacks and JS runtimes cluster closely on database reads. {D[dr[0]]} leads `db_read`, followed by {', '.join(D[l] for l in dr[1:4])}. {D[dw[0]]} leads `db_write`. Bun JIT and Bun AOT lead the high concurrency sweep. {top('upload')} leads `upload`, followed by {D[order('upload')[1]]} and {D[order('upload')[2]]}. Exact figures are in `index.html` and the tables below.",
            f"- Οι μεταγλωττισμένες στοίβες και οι χρόνοι εκτέλεσης JS βρίσκονται κοντά στις αναγνώσεις από τη βάση δεδομένων. Στην `db_read` προηγείται το {D[dr[0]]}, ακολουθούμενο από {', '.join(D[l] for l in dr[1:4])}. Στην `db_write` προηγείται το {D[dw[0]]}. Στο sweep υψηλής συγχρονικότητας προηγούνται τα Bun JIT και Bun AOT. Στην `upload` προηγείται το {top('upload')}, ακολουθούμενο από το {D[order('upload')[1]]} και το {D[order('upload')[2]]}. Οι ακριβείς αριθμοί βρίσκονται στο `index.html` και στους πίνακες παρακάτω.",
            f"- 编译型技术栈与 JS 运行时在数据库读取上非常接近。在 `db_read` 中，{D[dr[0]]} 领先，其次是 {', '.join(D[l] for l in dr[1:4])}。在 `db_write` 中，{D[dw[0]]} 领先。在高并发 sweep 中，Bun JIT 与 Bun AOT 领先。在 `upload` 中，{top('upload')} 领先，其次是 {D[order('upload')[1]]} 和 {D[order('upload')[2]]}。确切数字见 `index.html` 和下方表格。",
            f"- 컴파일 스택과 JS 런타임은 데이터베이스 읽기에서 서로 가깝습니다. `db_read`에서는 {D[dr[0]]}가 앞서고 그다음 {', '.join(D[l] for l in dr[1:4])}가 이어집니다. `db_write`에서는 {D[dw[0]]}가 앞섭니다. 높은 동시성 sweep에서는 Bun JIT와 Bun AOT가 앞섭니다. `upload`에서는 {top('upload')}가 앞서고 그다음 {D[order('upload')[1]]}와 {D[order('upload')[2]]}가 이어집니다. 정확한 수치는 `index.html`과 아래 표에 있습니다.",
            f"- コンパイル系スタックと JS ランタイムはデータベース読み取りで互いに近接しています。`db_read` では {D[dr[0]]} が先行し、次に {', '.join(D[l] for l in dr[1:4])} が続きます。`db_write` では {D[dw[0]]} が先行します。高並行 sweep では Bun JIT と Bun AOT が先行します。`upload` では {top('upload')} が先行し、次に {D[order('upload')[1]]} と {D[order('upload')[2]]} が続きます。正確な数値は `index.html` と以下の表にあります。",
            f"- Las pilas compiladas y los runtimes de JS se agrupan muy cerca en las lecturas de base de datos. {D[dr[0]]} lidera `db_read`, seguido de {', '.join(D[l] for l in dr[1:4])}. {D[dw[0]]} lidera `db_write`. Bun JIT y Bun AOT lideran el barrido de alta concurrencia. {top('upload')} lidera `upload`, seguido de {D[order('upload')[1]]} y {D[order('upload')[2]]}. Las cifras exactas están en `index.html` y en las tablas siguientes.",
        )
    )

    # 2 cache
    cm = order("cache_mixed")
    cp99 = [m(l, "cache_mixed")["p99_ms"] for l in L]
    cpk = [m(l, "cache_mixed")["peak_anon_mib"] for l in L]
    dbq = [
        d[l]["cache_stats"]["db_queries"]
        for l in L
        if d[l].get("cache_stats", {}).get("db_queries") is not None
    ]
    obs.append(
        T(
            f"- В `cache_mixed` лидирует {top('cache_mixed')}. Дальше идут {', '.join(D[l] for l in cm[1:5])}. Хвосты латентности различаются заметно сильнее пропускной способности. Около половины запросов идёт в PostgreSQL за промахами кэша, остальные попадают в горячий ключ. PHP защищает горячий ключ распределённым Redis-lock между своими воркерами, поэтому каждый промах платит сетевой round-trip. Остальные реализации используют singleflight внутри процесса. В `cache_read` лидирует {top('cache_read')}, следом {', '.join(D[l] for l in order('cache_read')[1:4])}. В этом сценарии ошибок нет: {noerr('cache_mixed')}.",
            f"- {top('cache_mixed')} leads `cache_mixed`, followed by {', '.join(D[l] for l in cm[1:5])}. Tail latencies spread wider than throughput does. About half of the requests miss the cache and go to PostgreSQL, while the rest hit the hot key. PHP guards the hot key with a distributed Redis lock across its workers, so each miss pays a network round trip. The other implementations use singleflight inside the process. {top('cache_read')} leads `cache_read`, followed by {', '.join(D[l] for l in order('cache_read')[1:4])}. This scenario ran with {noerr('cache_mixed')}.",
            f"- Το {top('cache_mixed')} προηγείται στο `cache_mixed`, ακολουθούμενο από {', '.join(D[l] for l in cm[1:5])}. Οι ουρές λανθάνουσας κατάστασης αποκλίνουν αισθητά περισσότερο από την απόδοση. Περίπου τα μισά αιτήματα χάνουν την cache και πηγαίνουν στην PostgreSQL, ενώ τα υπόλοιπα πετυχαίνουν το hot key. Η PHP προστατεύει το hot key με κατανεμημένο κλείδωμα Redis μεταξύ των εργαζομένων της, οπότε κάθε αστοχία πληρώνει ένα ταξίδι δικτύου μετ' επιστροφής. Οι άλλες υλοποιήσεις χρησιμοποιούν singleflight μέσα στη διεργασία. Το {top('cache_read')} προηγείται στο `cache_read`, ακολουθούμενο από {', '.join(D[l] for l in order('cache_read')[1:4])}. Αυτό το σενάριο εκτελέστηκε με {noerr('cache_mixed')}.",
            f"- 在 `cache_mixed` 中，{top('cache_mixed')} 领先，其次是 {', '.join(D[l] for l in cm[1:5])}。尾延迟的离散程度明显大于吞吐量的离散程度。约一半请求未命中缓存而访问 PostgreSQL，其余请求命中热点键。PHP 在其各 worker 之间用分布式 Redis 锁保护热点键，因此每次未命中都要支付一次网络往返开销。其他实现都在进程内使用合并请求（singleflight）。在 `cache_read` 中，{top('cache_read')} 领先，其次是 {', '.join(D[l] for l in order('cache_read')[1:4])}。该场景运行结果：{noerr('cache_mixed')}。",
            f"- `cache_mixed`에서는 {top('cache_mixed')}가 앞서고 그다음 {', '.join(D[l] for l in cm[1:5])}가 이어집니다. 꼬리 지연의 벌어짐은 처리량보다 훨씬 더 큽니다. 요청의 약 절반은 캐시를 놓치고 PostgreSQL로 가고 나머지는 핫 키를 맞춥니다. PHP는 자신의 워커들 사이에 분산 Redis 락으로 핫 키를 보호하므로 미스마다 네트워크 왕복 비용을 냅니다. 나머지 구현은 프로세스 내부에서 singleflight를 사용합니다. `cache_read`에서는 {top('cache_read')}가 앞서고 그다음 {', '.join(D[l] for l in order('cache_read')[1:4])}가 이어집니다. 이 시나리오는 {noerr('cache_mixed')} 상태로 실행됐습니다.",
            f"- `cache_mixed` では {top('cache_mixed')} が先行し、次に {', '.join(D[l] for l in cm[1:5])} が続きます。末尾遅延のばらつきはスループットよりはるかに大きく広がります。リクエストの約半分はキャッシュをミスして PostgreSQL へ向かい、残りはホットキーにヒットします。PHP は自身のワーカー間で分散 Redis ロックでホットキーを保護するため、ミスごとにネットワーク往復コストを払います。その他の実装はプロセス内で singleflight を使います。`cache_read` では {top('cache_read')} が先行し、次に {', '.join(D[l] for l in order('cache_read')[1:4])} が続きます。このシナリオは {noerr('cache_mixed')} の状態で実行されました。",
            f"- {top('cache_mixed')} lidera `cache_mixed`, seguido de {', '.join(D[l] for l in cm[1:5])}. Las latencias de cola se dispersan mucho más que el rendimiento. Alrededor de la mitad de las solicitudes fallan en la caché y van a PostgreSQL, mientras que el resto acierta en la clave caliente. PHP protege la clave caliente con un bloqueo distribuido de Redis entre sus workers, así que cada fallo paga un viaje de ida y vuelta por la red. Las demás implementaciones usan singleflight dentro del proceso. {top('cache_read')} lidera `cache_read`, seguido de {', '.join(D[l] for l in order('cache_read')[1:4])}. Este escenario se ejecutó con {noerr('cache_mixed')}.",
        )
    )

    # 3 mixed + idle
    mx = order("mixed")
    lowdeg = sorted(L, key=lambda l: deg(l))[:2]
    idle_sorted = sorted(L, key=lambda l: d[l]["idle_anon_mib"])
    obs.append(
        T(
            f"- В `mixed` лидирует {top('mixed')}, следом {', '.join(D[l] for l in mx[1:4])}. Деградация хвоста p99 здесь считается как отношение смешанного сценария к изолированному `db_read`. Самая низкая деградация у {D[lowdeg[0]]} и {D[lowdeg[1]]}. По idle RAM лидирует {D[idle_sorted[0]]}, вторым идёт {D[idle_sorted[1]]}. Самая высокая idle RAM у {D[idle_sorted[-1]]}.",
            f"- {top('mixed')} leads `mixed`, followed by {', '.join(D[l] for l in mx[1:4])}. We compute p99 tail degradation as the ratio of the mixed scenario to isolated `db_read`. {D[lowdeg[0]]} and {D[lowdeg[1]]} show the lowest degradation. {D[idle_sorted[0]]} has the lowest idle RAM, and {D[idle_sorted[1]]} is second. {D[idle_sorted[-1]]} has the highest idle RAM.",
            f"- Το {top('mixed')} προηγείται στο `mixed`, ακολουθούμενο από {', '.join(D[l] for l in mx[1:4])}. Υπολογίζουμε την υποβάθμιση ουράς p99 ως τον λόγο του μικτού σεναρίου προς το απομονωμένο `db_read`. Τα {D[lowdeg[0]]} και {D[lowdeg[1]]} παρουσιάζουν τη χαμηλότερη υποβάθμιση. Το {D[idle_sorted[0]]} έχει τη χαμηλότερη idle RAM και το {D[idle_sorted[1]]} είναι δεύτερο. Το {D[idle_sorted[-1]]} έχει την υψηλότερη idle RAM.",
            f"- 在 `mixed` 中，{top('mixed')} 领先，其次是 {', '.join(D[l] for l in mx[1:4])}。这里的 p99 尾延迟退化定义为混合场景与单独 `db_read` 之比。{D[lowdeg[0]]} 和 {D[lowdeg[1]]} 的退化最低。在空闲内存方面，{D[idle_sorted[0]]} 最低，{D[idle_sorted[1]]} 第二。{D[idle_sorted[-1]]} 的空闲内存最高。",
            f"- `mixed`에서는 {top('mixed')}가 앞서고 그다음 {', '.join(D[l] for l in mx[1:4])}가 이어집니다. 여기서는 p99 꼬리 저하를 혼합 시나리오 대 고립된 `db_read`의 비율로 계산합니다. {D[lowdeg[0]]}와 {D[lowdeg[1]]}가 가장 낮은 저하를 보입니다. idle RAM은 {D[idle_sorted[0]]}가 가장 낮고 {D[idle_sorted[1]]}가 그다음입니다. 가장 높은 idle RAM은 {D[idle_sorted[-1]]}입니다.",
            f"- `mixed` では {top('mixed')} が先行し、次に {', '.join(D[l] for l in mx[1:4])} が続きます。ここでは p99 末尾劣化を混合シナリオと単独の `db_read` の比として計算します。{D[lowdeg[0]]} と {D[lowdeg[1]]} が最も低い劣化を示します。idle RAM は {D[idle_sorted[0]]} が最も低く、次が {D[idle_sorted[1]]} です。{D[idle_sorted[-1]]} が最も高い idle RAM を示します。",
            f"- {top('mixed')} lidera `mixed`, seguido de {', '.join(D[l] for l in mx[1:4])}. Calculamos la degradación de cola p99 como la relación entre el escenario mixto y `db_read` aislado. {D[lowdeg[0]]} y {D[lowdeg[1]]} muestran la menor degradación. {D[idle_sorted[0]]} tiene la menor RAM en reposo, y {D[idle_sorted[1]]} ocupa el segundo lugar. {D[idle_sorted[-1]]} tiene la mayor RAM en reposo.",
        )
    )

    # 4 pipeline/transfer/aggregate
    pl = order("pipeline20")
    tr = order("transfer")
    ag = order("aggregate")
    obs.append(
        T(
            f"- В `pipeline20` решает драйвер. Лидирует {top('pipeline20')}, следом {', '.join(D[l] for l in pl[1:4])}. В `transfer` группа лидеров плотная: {', '.join(D[l] for l in tr[:5])}. Замыкает группу {D[tr[-1]]}. В `aggregate` лидирует {top('aggregate')}. Самая низкая группа здесь: {bot('aggregate', 2)}.",
            f"- The driver shapes `pipeline20` results. {top('pipeline20')} leads, followed by {', '.join(D[l] for l in pl[1:4])}. The leading group in `transfer` is tight: {', '.join(D[l] for l in tr[:5])}. {D[tr[-1]]} closes the group. {top('aggregate')} leads `aggregate`. {bot('aggregate', 2)} form the lowest group there.",
            f"- Το πρόγραμμα οδήγησης διαμορφώνει τα αποτελέσματα του `pipeline20`. Προηγείται το {top('pipeline20')}, ακολουθούμενο από {', '.join(D[l] for l in pl[1:4])}. Η ομάδα πρωτοπορίας στο `transfer` είναι σφιχτή: {', '.join(D[l] for l in tr[:5])}. Το {D[tr[-1]]} κλείνει την ομάδα. Το {top('aggregate')} προηγείται στο `aggregate`. Τα {bot('aggregate', 2)} αποτελούν εκεί τη χαμηλότερη ομάδα.",
            f"- 在 `pipeline20` 中，驱动决定结果。{top('pipeline20')} 领先，其次是 {', '.join(D[l] for l in pl[1:4])}。在 `transfer` 中，领先集团非常密集：{', '.join(D[l] for l in tr[:5])}。{D[tr[-1]]} 排在该集团末尾。在 `aggregate` 中，{top('aggregate')} 领先。最低组是 {bot('aggregate', 2)}。",
            f"- `pipeline20`에서는 드라이버가 결과를 좌우합니다. {top('pipeline20')}가 앞서고 그다음 {', '.join(D[l] for l in pl[1:4])}가 이어집니다. `transfer`의 선두 그룹은 촘촘합니다: {', '.join(D[l] for l in tr[:5])}. {D[tr[-1]]}가 그룹을 마칩니다. `aggregate`에서는 {top('aggregate')}가 앞섭니다. {bot('aggregate', 2)}가 거기서 가장 낮은 그룹을 이룹니다.",
            f"- `pipeline20` ではドライバが結果を形作ります。{top('pipeline20')} が先行し、次に {', '.join(D[l] for l in pl[1:4])} が続きます。`transfer` の先頭グループは密接しています: {', '.join(D[l] for l in tr[:5])}. {D[tr[-1]]} がグループを締めます。`aggregate` では {top('aggregate')} が先行します。そこでは {bot('aggregate', 2)} が最も低いグループです。",
            f"- El controlador determina los resultados de `pipeline20`. {top('pipeline20')} lidera, seguido de {', '.join(D[l] for l in pl[1:4])}. El grupo líder en `transfer` es compacto: {', '.join(D[l] for l in tr[:5])}. {D[tr[-1]]} cierra el grupo. {top('aggregate')} lidera `aggregate`. {bot('aggregate', 2)} forman allí el grupo más bajo.",
        )
    )

    # 5 argon
    ar = order("argon2")
    ap50 = [m(l, "argon2")["p50_ms"] for l in L]
    ap99 = [m(l, "argon2")["p99_ms"] for l in L]
    apk = [m(l, "argon2")["peak_anon_mib"] for l in L]
    amin = min(((m(l, "argon2")["peak_anon_mib"], l) for l in L))
    amax = max(((m(l, "argon2")["peak_anon_mib"], l) for l in L))
    aret = sorted(
        (
            (
                e(l, "argon2").get("post_anon_mib", 0)
                / m(l, "argon2")["peak_anon_mib"]
                * 100
                if m(l, "argon2")["peak_anon_mib"]
                else 0
            ),
            l,
        )
        for l in L
    )
    ret_names = [l for _, l in sorted(aret, reverse=True)]
    obs.append(
        T(
            f"- Argon2id выполняет hash и verify под семафором. Лидируют {top('argon2', 2)}, следом {', '.join(D[l] for l in ar[2:5])}. Замыкает группу {bot('argon2')}. Все реализации укладываются в лимит памяти по этой нагрузке. Пик памяти ниже всего у {D[amin[1]]}, выше всего у {D[amax[1]]}. После нагрузки больше всего памяти удерживают {', '.join(D[l] for l in ret_names[:3])}. Меньше всех удерживает {D[ret_names[-1]]}. Python ограничивает арены через `MALLOC_ARENA_MAX=2`. Elixir использует `argon2_elixir` с `m_cost=14`. Deno считает Argon2id в 8 WASM-воркерах. В этом сценарии: {noerr('argon2')}.",
            f"- Argon2id runs hash and verify under a semaphore. {top('argon2', 2)} lead, followed by {', '.join(D[l] for l in ar[2:5])}. {bot('argon2')} closes the group. Every implementation stays within the memory limit for this load. {D[amin[1]]} shows the lowest peak memory, and {D[amax[1]]} shows the highest. {', '.join(D[l] for l in ret_names[:3])} retain the most memory after the load. {D[ret_names[-1]]} retains the least. Python limits its arenas through `MALLOC_ARENA_MAX=2`. Elixir uses `argon2_elixir` with `m_cost=14`. Deno computes Argon2id in 8 WASM workers. This scenario ran with {noerr('argon2')}.",
            f"- Το Argon2id εκτελεί hash και verify κάτω από έναν σημαφόρο. Προηγούνται τα {top('argon2', 2)}, ακολουθούμενα από {', '.join(D[l] for l in ar[2:5])}. Το {bot('argon2')} κλείνει την ομάδα. Κάθε υλοποίηση παραμένει εντός του ορίου μνήμης για αυτό το φορτίο. Το {D[amin[1]]} παρουσιάζει τη χαμηλότερη μέγιστη μνήμη και το {D[amax[1]]} την υψηλότερη. Τα {', '.join(D[l] for l in ret_names[:3])} διατηρούν τη μεγαλύτερη μνήμη μετά το φορτίο. Το {D[ret_names[-1]]} διατηρεί τη μικρότερη. Η Python περιορίζει τις αρένες της μέσω του `MALLOC_ARENA_MAX=2`. Η Elixir χρησιμοποιεί το `argon2_elixir` με `m_cost=14`. Η Deno υπολογίζει το Argon2id σε 8 εργαζόμενους WASM. Αυτό το σενάριο εκτελέστηκε με {noerr('argon2')}.",
            f"- Argon2id 在信号量下执行 hash 和 verify。{top('argon2', 2)} 领先，其次是 {', '.join(D[l] for l in ar[2:5])}。{bot('argon2')} 排在末尾。所有实现都在该负载的内存限额内。{D[amin[1]]} 的峰值内存最低，{D[amax[1]]} 最高。负载结束后保留内存最多的是 {', '.join(D[l] for l in ret_names[:3])}，保留最少的是 {D[ret_names[-1]]}。Python 通过 `MALLOC_ARENA_MAX=2` 限制其竞技场。Elixir 使用 `argon2_elixir`，其中 `m_cost=14`。Deno 计算 Argon2id 时使用 8 个 WASM worker。该场景运行结果：{noerr('argon2')}。",
            f"- Argon2id는 세마포어 아래에서 hash와 verify를 실행합니다. {top('argon2', 2)}가 앞서고 그다음 {', '.join(D[l] for l in ar[2:5])}가 이어집니다. {bot('argon2')}가 그룹을 마칩니다. 모든 구현이 이 부하의 메모리 한도 안에 들어갑니다. {D[amin[1]]}가 가장 낮은 피크 메모리를 보이고 {D[amax[1]]}가 가장 높습니다. 부하 후 메모리를 가장 많이 유지하는 쪽은 {', '.join(D[l] for l in ret_names[:3])}이며 가장 적게 유지하는 쪽은 {D[ret_names[-1]]}입니다. Python은 `MALLOC_ARENA_MAX=2`로 아레나를 제한합니다. Elixir는 `argon2_elixir`를 `m_cost=14`와 함께 사용합니다. Deno는 Argon2id를 8개의 WASM 워커에서 계산합니다. 이 시나리오는 {noerr('argon2')} 상태로 실행됐습니다.",
            f"- Argon2id はセマフォの下で hash と verify を実行します。{top('argon2', 2)} が先行し、次に {', '.join(D[l] for l in ar[2:5])} が続きます。{bot('argon2')} がグループを締めます。すべての実装がこの負荷のメモリ制限内に収まります。{D[amin[1]]} が最も低いピークメモリを示し、{D[amax[1]]} が最も高い値を示します。負荷後に最も多くのメモリを保持するのは {', '.join(D[l] for l in ret_names[:3])} で、最も少ないのは {D[ret_names[-1]]} です。Python は `MALLOC_ARENA_MAX=2` でアリーナを制限します。Elixir は `argon2_elixir` を `m_cost=14` とともに使います。Deno は Argon2id を 8 個の WASM ワーカーで計算します。このシナリオは {noerr('argon2')} の状態で実行されました。",
            f"- Argon2id ejecuta hash y verify bajo un semáforo. {top('argon2', 2)} lideran, seguidos de {', '.join(D[l] for l in ar[2:5])}. {bot('argon2')} cierra el grupo. Todas las implementaciones se mantienen dentro del límite de memoria para esta carga. {D[amin[1]]} muestra el menor pico de memoria, y {D[amax[1]]} muestra el mayor. {', '.join(D[l] for l in ret_names[:3])} retienen la mayor cantidad de memoria tras la carga. {D[ret_names[-1]]} retiene la menor. Python limita sus arenas mediante `MALLOC_ARENA_MAX=2`. Elixir usa `argon2_elixir` con `m_cost=14`. Deno calcula Argon2id en 8 workers WASM. Este escenario se ejecutó con {noerr('argon2')}.",
        )
    )

    # 6 QR + bcrypt
    qr = order("qr")
    pw = order("password")
    obs.append(
        T(
            f"- QR PNG: каждая реализация считает QR и кодирует PNG сама. Пиксели совпадают у всех реализаций. В QR лидирует {top('qr')}, следом {', '.join(D[l] for l in qr[1:4])}. Замыкает группу {bot('qr')}. В bcrypt лидирует {top('password')}, следом {', '.join(D[l] for l in pw[1:3])}.",
            f"- QR PNG: every implementation computes the QR code and encodes the PNG itself. All implementations produce identical pixels. {top('qr')} leads the QR scenario, followed by {', '.join(D[l] for l in qr[1:4])}. {bot('qr')} closes the group. {top('password')} leads bcrypt, followed by {', '.join(D[l] for l in pw[1:3])}.",
            f"- QR PNG: κάθε υλοποίηση υπολογίζει τον κώδικα QR και κωδικοποιεί το PNG η ίδια. Όλες οι υλοποιήσεις παράγουν πανομοιότυπα εικονοστοιχεία. Το {top('qr')} προηγείται στο σενάριο QR, ακολουθούμενο από {', '.join(D[l] for l in qr[1:4])}. Το {bot('qr')} κλείνει την ομάδα. Το {top('password')} προηγείται στο bcrypt, ακολουθούμενο από {', '.join(D[l] for l in pw[1:3])}.",
            f"- QR PNG：每个实现都自行计算二维码并编码 PNG。所有实现生成的像素完全相同。在 QR 场景中，{top('qr')} 领先，其次是 {', '.join(D[l] for l in qr[1:4])}。{bot('qr')} 排在末尾。在 bcrypt 中，{top('password')} 领先，其次是 {', '.join(D[l] for l in pw[1:3])}。",
            f"- QR PNG: 모든 구현이 QR 코드와 PNG를 직접 계산하고 인코딩합니다. 모든 구현이 동일한 픽셀을 냅니다. `qr` 시나리오에서는 {top('qr')}가 앞서고 그다음 {', '.join(D[l] for l in qr[1:4])}가 이어지며 {bot('qr')}가 그룹을 마칩니다. bcrypt에서는 {top('password')}가 앞서고 그다음 {', '.join(D[l] for l in pw[1:3])}가 이어집니다.",
            f"- QR PNG: すべての実装が QR コードと PNG を自身で計算しエンコードします。すべての実装が同一のピクセルを生成します。QR シナリオでは {top('qr')} が先行し、次に {', '.join(D[l] for l in qr[1:4])} が続き、{bot('qr')} がグループを締めます。bcrypt では {top('password')} が先行し、次に {', '.join(D[l] for l in pw[1:3])} が続きます。",
            f"- QR PNG: cada implementación calcula el código QR y codifica el PNG por sí misma. Todas las implementaciones producen píxeles idénticos. {top('qr')} lidera el escenario QR, seguido de {', '.join(D[l] for l in qr[1:4])}. {bot('qr')} cierra el grupo. {top('password')} lidera bcrypt, seguido de {', '.join(D[l] for l in pw[1:3])}.",
        )
    )

    # 7 per-language
    csp = max(m("csharp", sc)["peak_anon_mib"] for sc in d["csharp"]["endpoints"])
    obs.append(
        T(
            "- C# на .NET с Kestrel и Npgsql занимает второе место в QR после Rust. Стек держится в лидирующей группе в auth и cache_read. В `pipeline20` C# идёт следом за Go. Деградация хвоста в `mixed` у C# самая низкая в выборке. Пик памяти относится к верхней группе, а idle RAM остаётся низкой.",
            "- C# on .NET with Kestrel and Npgsql places second in QR behind Rust. This stack stays in the leading group on auth and cache_read. C# follows Go on `pipeline20`. C# shows the lowest tail degradation in `mixed` across the sample. Its peak memory belongs to the upper group, while idle RAM stays low.",
            "- Η C# σε .NET με Kestrel και Npgsql καταλαμβάνει τη δεύτερη θέση στο QR πίσω από τη Rust. Αυτή η στοίβα παραμένει στην ομάδα πρωτοπορίας στο auth και στο cache_read. Η C# ακολουθεί την Go στο `pipeline20`. Η C# παρουσιάζει τη χαμηλότερη υποβάθμιση ουράς στο `mixed` σε όλο το δείγμα. Η μέγιστη μνήμη της ανήκει στην ανώτερη ομάδα, ενώ η idle RAM παραμένει χαμηλή.",
            "- C# 在 .NET 上结合 Kestrel 与 Npgsql，在 QR 中位居 Rust 之后的第二名。该技术栈在 auth 和 cache_read 中保持领先集团。在 `pipeline20` 中，C# 紧随 Go 之后。C# 在 `mixed` 中的尾延迟退化为样本中最低。它的峰值内存属于上层，而空闲内存保持很低。",
            "- .NET의 Kestrel과 Npgsql을 쓰는 C#는 Rust에 이어 QR에서 두 번째를 차지합니다. 이 스택은 auth와 cache_read에서 선두 그룹에 머무릅니다. `pipeline20`에서는 C#가 Go를 뒤따릅니다. `mixed`에서 C#는 표본 중 가장 낮은 꼬리 저하를 보입니다. 피크 메모리는 상위 그룹에 속하지만 idle RAM은 낮게 유지됩니다.",
            "- .NET の Kestrel と Npgsql を使う C# は Rust に次いで QR で二位です。このスタックは auth と cache_read で先頭グループに留まります。`pipeline20` では C# が Go の後に続きます。`mixed` における C# の末尾劣化はサンプル中で最も低くなっています。ピークメモリは上位グループに属する一方、idle RAM は低く保たれます。",
            "- C# en .NET con Kestrel y Npgsql ocupa el segundo lugar en QR tras Rust. Esta pila se mantiene en el grupo líder en auth y cache_read. C# sigue a Go en `pipeline20`. C# muestra la menor degradación de cola en `mixed` de toda la muestra. Su pico de memoria pertenece al grupo superior, mientras que la RAM en reposo se mantiene baja.",
        )
    )
    obs.append(
        T(
            "- Java на виртуальных потоках и JDK HttpServer держится в верхней группе в `mixed`, auth и sweep на высокой конкурентности. В `pipeline20` стек относится к нижней группе. Argon2id у Java идёт заметно медленнее лидирующей группы. JVM занимает много памяти в простое, и холодный старт относится к медленным в выборке.",
            "- Java on virtual threads with the JDK HttpServer stays in the upper group on `mixed`, auth and the high concurrency sweep. This stack belongs to the lower group on `pipeline20`. Java runs Argon2id noticeably slower than the leading group. The JVM uses substantial idle memory, and cold start belongs to the slower group in this sample.",
            "- Η Java σε εικονικά νήματα με το JDK HttpServer παραμένει στην ανώτερη ομάδα στο `mixed`, στο auth και στο sweep υψηλής συγχρονικότητας. Αυτή η στοίβα ανήκει στη χαμηλότερη ομάδα στο `pipeline20`. Η Java εκτελεί το Argon2id αισθητά πιο αργά από την ομάδα πρωτοπορίας. Το JVM χρησιμοποιεί σημαντική μνήμη idle και η ψυχρή εκκίνηση ανήκει στη βραδύτερη ομάδα σε αυτό το δείγμα.",
            "- Java 使用虚拟线程与 JDK HttpServer，在 `mixed`、auth 和高并发 sweep 中保持上层表现。该技术栈在 `pipeline20` 中属于下层。Java 的 Argon2id 明显慢于领先集团。JVM 的空闲内存占用很大，冷启动在本样本中属于较慢一档。",
            "- JDK HttpServer와 가상 스레드를 쓰는 Java는 `mixed`, auth, 높은 동시성 sweep에서 상위 그룹에 머무릅니다. 이 스택은 `pipeline20`에서 하위 그룹에 속합니다. Java의 Argon2id는 선두 그룹보다 눈에 띄게 느리게 실행됩니다. JVM은 상당한 idle 메모리를 사용하고 콜드 스타트는 표본에서 더 느린 그룹에 속합니다.",
            "- JDK HttpServer と仮想スレッドを使う Java は `mixed`、auth、高並行 sweep で上位グループに留まります。このスタックは `pipeline20` で下位グループに属します。Java の Argon2id は先頭グループより目に見えて遅く実行されます。JVM は大きな idle メモリを使い、コールドスタートはサンプル中の遅いグループに属します。",
            "- Java en hilos virtuales con JDK HttpServer se mantiene en el grupo superior en `mixed`, auth y el barrido de alta concurrencia. Esta pila pertenece al grupo inferior en `pipeline20`. Java ejecuta Argon2id notablemente más lento que el grupo líder. La JVM usa una cantidad considerable de memoria en reposo, y el arranque en frío pertenece al grupo más lento de esta muestra.",
        )
    )
    obs.append(
        T(
            "- Deno с `Deno.serve` на Rust/Hyper удерживает второе место в cache_read. В upload и QR стек относится к нижней группе. Argon2id Deno считает через `hash-wasm` в 8 Web Workers и занимает нижнюю позицию в Argon2id. Idle RAM у Deno высокая, холодный старт относится к медленной группе.",
            "- Deno on `Deno.serve` with Rust/Hyper holds second place on cache_read. This stack belongs to the lower group on upload and QR. Deno computes Argon2id through `hash-wasm` in 8 Web Workers and sits at the bottom of the Argon2id group. Deno shows high idle RAM, and cold start belongs to the slower group.",
            "- Η Deno στο `Deno.serve` με Rust/Hyper κατέχει τη δεύτερη θέση στο cache_read. Αυτή η στοίβα ανήκει στη χαμηλότερη ομάδα στο upload και στο QR. Η Deno υπολογίζει το Argon2id μέσω του `hash-wasm` σε 8 Web Workers και βρίσκεται στο κάτω μέρος της ομάδας Argon2id. Η Deno παρουσιάζει υψηλή idle RAM και η ψυχρή εκκίνηση ανήκει στη βραδύτερη ομάδα.",
            "- Deno 基于 `Deno.serve` 与 Rust/Hyper，在 cache_read 中保持第二名。该技术栈在 upload 和 QR 中属于下层。Deno 计算 Argon2id 时通过 `hash-wasm` 使用 8 个 Web Worker，并在 Argon2id 集团中排在最末。Deno 的空闲内存很高，冷启动属于较慢一档。",
            "- Rust/Hyper 기반 `Deno.serve`를 쓰는 Deno는 cache_read에서 두 번째를 유지합니다. 이 스택은 upload와 QR에서 하위 그룹에 속합니다. Deno는 Argon2id를 `hash-wasm`을 통해 8개의 Web Worker에서 계산하며 Argon2id 그룹 최하위에 있습니다. Deno는 높은 idle RAM을 보이고 콜드 스타트는 더 느린 그룹에 속합니다.",
            "- Rust/Hyper 上の `Deno.serve` を使う Deno は cache_read で二位を保ちます。このスタックは upload と QR で下位グループに属します。Deno は Argon2id を `hash-wasm` を通じて 8 個の Web Worker で計算し、Argon2id グループの最下位に位置します。Deno は高い idle RAM を示し、コールドスタートは遅いグループに属します。",
            "- Deno en `Deno.serve` con Rust/Hyper mantiene el segundo lugar en cache_read. Esta pila pertenece al grupo inferior en upload y QR. Deno calcula Argon2id mediante `hash-wasm` en 8 Web Workers y ocupa el último lugar del grupo de Argon2id. Deno muestra una RAM en reposo alta, y el arranque en frío pertenece al grupo más lento.",
        )
    )
    obs.append(
        T(
            "- Elixir на Bandit и Plug с Postgrex и Redix лидирует в Argon2id и bcrypt. В QR стек замыкает группу. В `pipeline20` и parse Elixir относится к нижней группе. NIF `bcrypt_elixir` и `argon2_elixir` работают на 8 dirty CPU schedulers. Micro у Elixir относится к самым медленным в выборке.",
            "- Elixir on Bandit and Plug with Postgrex and Redix leads Argon2id and bcrypt. This stack closes the QR group. Elixir belongs to the lower group on `pipeline20` and parse. The NIFs `bcrypt_elixir` and `argon2_elixir` run on 8 dirty CPU schedulers. Elixir belongs to the slowest group in micro.",
            "- Η Elixir σε Bandit και Plug με Postgrex και Redix προηγείται στο Argon2id και στο bcrypt. Αυτή η στοίβα κλείνει την ομάδα QR. Η Elixir ανήκει στη χαμηλότερη ομάδα στο `pipeline20` και στο parse. Τα NIF `bcrypt_elixir` και `argon2_elixir` εκτελούνται σε 8 dirty CPU schedulers. Η Elixir ανήκει στη βραδύτερη ομάδα στο micro.",
            "- Elixir 基于 Bandit 与 Plug，结合 Postgrex 和 Redix，在 Argon2id 和 bcrypt 中领先。该技术栈在 QR 中排在末尾。在 `pipeline20` 和 parse 中，Elixir 属于下层。NIF `bcrypt_elixir` 和 `argon2_elixir` 运行在 8 个 dirty CPU 调度器上。Elixir 在 micro 中属于最慢一档。",
            "- Postgrex와 Redix를 쓰는 Bandit과 Plug 기반 Elixir가 Argon2id와 bcrypt를 이끕니다. 이 스택이 QR 그룹을 마칩니다. `pipeline20`과 parse에서 Elixir는 하위 그룹에 속합니다. NIF `bcrypt_elixir`와 `argon2_elixir`는 8개의 dirty CPU 스케줄러에서 실행됩니다. micro에서 Elixir는 가장 느린 그룹에 속합니다.",
            "- Postgrex と Redix を伴う Bandit と Plug 上の Elixir が Argon2id と bcrypt をリードします。このスタックが QR グループを締めます。`pipeline20` と parse では Elixir が下位グループに属します。NIF `bcrypt_elixir` と `argon2_elixir` は 8 個の dirty CPU スケジューラで実行されます。micro では Elixir が最も遅いグループに属します。",
            "- Elixir en Bandit y Plug con Postgrex y Redix lidera Argon2id y bcrypt. Esta pila cierra el grupo de QR. Elixir pertenece al grupo inferior en `pipeline20` y parse. Los NIF `bcrypt_elixir` y `argon2_elixir` se ejecutan en 8 planificadores de CPU sucios. Elixir pertenece al grupo más lento en micro.",
        )
    )
    b = d["bun-aot"]
    j = d["bun"]
    swa = sw1000("bun-aot")
    swj = sw1000("bun")
    aot_leads = [
        sc
        for sc in [
            "db_read",
            "db_write",
            "auth",
            "upload",
            "media",
            "media_read",
            "stream",
            "large_json",
            "parse",
            "cache_read",
            "cache_mixed",
            "pipeline20",
            "db_join",
            "batch_write",
            "transfer",
            "mixed",
            "qr",
        ]
        if rps("bun-aot", sc) >= rps("bun", sc)
    ]
    jit_leads = [
        sc
        for sc in [
            "db_read",
            "db_write",
            "auth",
            "upload",
            "media",
            "media_read",
            "stream",
            "large_json",
            "parse",
            "cache_read",
            "cache_mixed",
            "pipeline20",
            "db_join",
            "batch_write",
            "transfer",
            "mixed",
            "qr",
        ]
        if rps("bun", sc) > rps("bun-aot", sc)
    ]
    obs.append(
        T(
            f"- Bun AOT собирает тот же код командой `bun compile --trim --no-compile-function-source --obfuscate` в два процесса. Idle RAM у AOT ниже, чем у JIT. Холодный старт AOT относится к быстрой группе. В micro AOT проходит быстрее JIT и занимает больше памяти, чем JIT. В Argon2id AOT держится в верхней группе и показывает низкий пик памяти. AOT впереди JIT в сценариях: {', '.join(aot_leads)}. JIT впереди в сценариях: {', '.join(jit_leads)}.",
            f"- Bun AOT compiles the same code with `bun compile --trim --no-compile-function-source --obfuscate` into two processes. AOT uses less idle RAM than JIT. AOT cold start belongs to the fast group. AOT finishes micro faster than JIT and uses more memory there. AOT sits in the upper group on Argon2id and shows a low peak memory for that scenario. AOT leads JIT on: {', '.join(aot_leads)}. JIT leads AOT on: {', '.join(jit_leads)}.",
            f"- Η Bun AOT μεταγλωττίζει τον ίδιο κώδικα με το `bun compile --trim --no-compile-function-source --obfuscate` σε δύο διεργασίες. Η AOT χρησιμοποιεί λιγότερη idle RAM από την JIT. Η ψυχρή εκκίνηση της AOT ανήκει στην ομάδα ταχείας εκκίνησης. Η AOT ολοκληρώνει το micro γρηγορότερα από την JIT και χρησιμοποιεί περισσότερη μνήμη εκεί. Η AOT ανήκει στην ανώτερη ομάδα στο Argon2id και παρουσιάζει χαμηλή μέγιστη μνήμη για αυτό το σενάριο. Η AOT προηγείται της JIT στα εξής: {', '.join(aot_leads)}. Η JIT προηγείται της AOT στα εξής: {', '.join(jit_leads)}.",
            f"- Bun AOT 用 `bun compile --trim --no-compile-function-source --obfuscate` 将同一代码编译为两个进程。AOT 的空闲内存低于 JIT。AOT 冷启动属于快速一档。在 micro 中，AOT 比 JIT 完成得更快，但占用更多内存。在 Argon2id 中，AOT 保持上层表现且该场景峰值内存很低。AOT 领先 JIT 的场景：{', '.join(aot_leads)}。JIT 领先 AOT 的场景：{', '.join(jit_leads)}。",
            f"- Bun AOT는 동일한 코드를 `bun compile --trim --no-compile-function-source --obfuscate`로 두 프로세스로 컴파일합니다. AOT는 JIT보다 idle RAM이 적습니다. AOT 콜드 스타트는 빠른 그룹에 속합니다. micro에서는 AOT가 JIT보다 빨리 끝나고 메모리는 더 많이 사용합니다. Argon2id에서 AOT는 상위 그룹에 있으며 해당 시나리오에서 낮은 피크 메모리를 보입니다. AOT가 JIT를 앞서는 시나리오: {', '.join(aot_leads)}. JIT가 AOT를 앞서는 시나리오: {', '.join(jit_leads)}.",
            f"- Bun AOT は同じコードを `bun compile --trim --no-compile-function-source --obfuscate` で二つのプロセスにコンパイルします。AOT は JIT より idle RAM が少なくなります。AOT のコールドスタートは速いグループに属します。micro では AOT が JIT より速く終了し、より多くのメモリを使います。Argon2id では AOT が上位グループにあり、そのシナリオで低いピークメモリを示します。AOT が JIT をリードするシナリオ: {', '.join(aot_leads)}. JIT が AOT をリードするシナリオ: {', '.join(jit_leads)}.",
            f"- Bun AOT compila el mismo código con `bun compile --trim --no-compile-function-source --obfuscate` en dos procesos. AOT usa menos RAM en reposo que JIT. El arranque en frío de AOT pertenece al grupo rápido. AOT termina micro más rápido que JIT y usa más memoria allí. AOT se sitúa en el grupo superior en Argon2id y muestra un pico de memoria bajo para ese escenario. AOT lidera a JIT en: {', '.join(aot_leads)}. JIT lidera a AOT en: {', '.join(jit_leads)}.",
        )
    )

    # 8 auth
    au = order("auth")
    ap99 = [m(l, "auth")["p99_ms"] for l in L]
    apk2 = [m(l, "auth")["peak_anon_mib"] for l in L]
    obs.append(
        T(
            f"- JWT auth выполняет подписание и проверку HS256 за 2 HTTP-вызова. Лидирует {top('auth')}, следом {', '.join(D[l] for l in au[1:5])}. Замыкает группу {bot('auth')}. В этом сценарии: {noerr('auth')}.",
            f"- JWT auth signs and verifies HS256 over 2 HTTP calls. {top('auth')} leads, followed by {', '.join(D[l] for l in au[1:5])}. {bot('auth')} closes the group. This scenario ran with {noerr('auth')}.",
            f"- Το JWT auth υπογράφει και επαληθεύει το HS256 σε 2 κλήσεις HTTP. Προηγείται το {top('auth')}, ακολουθούμενο από {', '.join(D[l] for l in au[1:5])}. Το {bot('auth')} κλείνει την ομάδα. Αυτό το σενάριο εκτελέστηκε με {noerr('auth')}.",
            f"- JWT auth 完成 HS256 的签名与验证，共 2 次 HTTP 调用。{top('auth')} 领先，其次是 {', '.join(D[l] for l in au[1:5])}。{bot('auth')} 排在末尾。该场景运行结果：{noerr('auth')}。",
            f"- JWT auth는 HS256에 서명하고 2개의 HTTP 호출로 검증합니다. {top('auth')}가 앞서고 그다음 {', '.join(D[l] for l in au[1:5])}가 이어지며 {bot('auth')}가 그룹을 마칩니다. 이 시나리오는 {noerr('auth')} 상태로 실행됐습니다.",
            f"- JWT auth は HS256 に署名し2回の HTTP 呼び出しで検証します。{top('auth')} が先行し、次に {', '.join(D[l] for l in au[1:5])} が続き、{bot('auth')} がグループを締めます。このシナリオは {noerr('auth')} の状態で実行されました。",
            f"- JWT auth firma y verifica HS256 en 2 llamadas HTTP. {top('auth')} lidera, seguido de {', '.join(D[l] for l in au[1:5])}. {bot('auth')} cierra el grupo. Este escenario se ejecutó con {noerr('auth')}.",
        )
    )

    # 9 db_join + batch
    dj = order("db_join")
    bw = order("batch_write")
    obs.append(
        T(
            f"- Сложный SELECT с JOIN по большому набору строк упаковывает результаты плотно. Лидирует {top('db_join')}, следом {', '.join(D[l] for l in dj[1:4])}. Замыкает группу {bot('db_join')}. В пакетной записи лидирует {top('batch_write')}, а {bot('batch_write')} замыкает группу с большим отрывом. Ошибки в обоих сценариях: {noerr('db_join')}.",
            f"- The complex SELECT with a JOIN over many rows packs the results tightly. {top('db_join')} leads, followed by {', '.join(D[l] for l in dj[1:4])}. {bot('db_join')} closes the group. {top('batch_write')} leads batch writes, while {bot('batch_write')} closes that group with a wide gap. Errors in both scenarios: {noerr('db_join')}.",
            f"- Το σύνθετο SELECT με JOIN σε πολλές γραμμές συσκευάζει σφιχτά τα αποτελέσματα. Προηγείται το {top('db_join')}, ακολουθούμενο από {', '.join(D[l] for l in dj[1:4])}. Το {bot('db_join')} κλείνει την ομάδα. Το {top('batch_write')} προηγείται στις ομαδικές εγγραφές, ενώ το {bot('batch_write')} κλείνει εκείνη την ομάδα με μεγάλη διαφορά. Σφάλματα και στα δύο σενάρια: {noerr('db_join')}.",
            f"- 带 JOIN 的复杂 SELECT 处理大量行，结果非常密集。{top('db_join')} 领先，其次是 {', '.join(D[l] for l in dj[1:4])}。{bot('db_join')} 排在末尾。在批量写入中，{top('batch_write')} 领先，{bot('batch_write')} 以较大差距垫底。两个场景的错误情况：{noerr('db_join')}。",
            f"- 많은 행에 대한 JOIN을 쓰는 복잡한 SELECT는 결과를 촘촘히 묶습니다. {top('db_join')}가 앞서고 그다음 {', '.join(D[l] for l in dj[1:4])}가 이어지며 {bot('db_join')}가 그룹을 마칩니다. 배치 쓰기에서는 {top('batch_write')}가 앞서고 {bot('batch_write')}가 큰 차이로 그룹을 마칩니다. 두 시나리오의 오류: {noerr('db_join')}.",
            f"- 多くの行に対する JOIN を使う複雑な SELECT は結果を密にまとめます。{top('db_join')} が先行し、次に {', '.join(D[l] for l in dj[1:4])} が続き、{bot('db_join')} がグループを締めます。バッチ書き込みでは {top('batch_write')} が先行し、{bot('batch_write')} が大きな差でグループを締めます。両シナリオのエラー: {noerr('db_join')}.",
            f"- El SELECT complejo con JOIN sobre muchas filas empaqueta los resultados de forma compacta. {top('db_join')} lidera, seguido de {', '.join(D[l] for l in dj[1:4])}. {bot('db_join')} cierra el grupo. {top('batch_write')} lidera las escrituras por lotes, mientras que {bot('batch_write')} cierra ese grupo con una gran diferencia. Errores en ambos escenarios: {noerr('db_join')}.",
        )
    )

    # 10 media_read + large_json
    mr = order("media_read")
    lj = order("large_json")
    obs.append(
        T(
            f"- Чтение готового объекта из S3 упаковывает верхнюю группу плотно. Лидирует {top('media_read')}, следом {', '.join(D[l] for l in mr[1:5])}. В большом JSON лидирует {top('large_json')}, следом {', '.join(D[l] for l in lj[1:4])}. Замыкает JSON-группу {bot('large_json')}. Ошибки в обоих сценариях: {noerr('media_read')}.",
            f"- Reading a stored object from S3 packs the upper group tightly. {top('media_read')} leads, followed by {', '.join(D[l] for l in mr[1:5])}. {top('large_json')} leads large JSON, followed by {', '.join(D[l] for l in lj[1:4])}. {bot('large_json')} closes the JSON group. Errors in both scenarios: {noerr('media_read')}.",
            f"- Η ανάγνωση αποθηκευμένου αντικειμένου από το S3 συσκευάζει σφιχτά την ανώτερη ομάδα. Προηγείται το {top('media_read')}, ακολουθούμενο από {', '.join(D[l] for l in mr[1:5])}. Το {top('large_json')} προηγείται στο μεγάλο JSON, ακολουθούμενο από {', '.join(D[l] for l in lj[1:4])}. Το {bot('large_json')} κλείνει την ομάδα JSON. Σφάλματα και στα δύο σενάρια: {noerr('media_read')}.",
            f"- 从 S3 读取已存储对象时，上层集团非常密集。{top('media_read')} 领先，其次是 {', '.join(D[l] for l in mr[1:5])}。在大 JSON 中，{top('large_json')} 领先，其次是 {', '.join(D[l] for l in lj[1:4])}。{bot('large_json')} 排在 JSON 集团末尾。两个场景的错误情况：{noerr('media_read')}。",
            f"- S3에 저장된 객체를 읽으면 상위 그룹이 촘촘해집니다. {top('media_read')}가 앞서고 그다음 {', '.join(D[l] for l in mr[1:5])}가 이어집니다. 큰 JSON에서는 {top('large_json')}가 앞서고 그다음 {', '.join(D[l] for l in lj[1:4])}가 이어지며 {bot('large_json')}가 JSON 그룹을 마칩니다. 두 시나리오의 오류: {noerr('media_read')}.",
            f"- S3 に格納されたオブジェクトを読むと上位グループが密にまとまります。{top('media_read')} が先行し、次に {', '.join(D[l] for l in mr[1:5])} が続きます。大きな JSON では {top('large_json')} が先行し、次に {', '.join(D[l] for l in lj[1:4])} が続き、{bot('large_json')} が JSON グループを締めます。両シナリオのエラー: {noerr('media_read')}.",
            f"- Leer un objeto almacenado desde S3 empaqueta el grupo superior de forma compacta. {top('media_read')} lidera, seguido de {', '.join(D[l] for l in mr[1:5])}. {top('large_json')} lidera en JSON grande, seguido de {', '.join(D[l] for l in lj[1:4])}. {bot('large_json')} cierra el grupo JSON. Errores en ambos escenarios: {noerr('media_read')}.",
        )
    )

    # 11-13 micro groups
    obs.append(
        T(
            f"- В разборе URL и query/form лидирует {mb('url')}. Самая медленная группа здесь: {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[0]]} и {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[1]]}.",
            f"- {mb('url')} leads URL and query/form parsing. The slowest group here consists of {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[0]]} and {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[1]]}.",
            f"- Το {mb('url')} προηγείται στην ανάλυση URL και query/form. Η βραδύτερη ομάδα εδώ αποτελείται από το {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[0]]} και το {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[1]]}.",
            f"- 在 URL 与 query/form 解析中，{mb('url')} 领先。最慢一档是 {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[0]]} 和 {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[1]]}。",
            f"- URL과 query/form 파싱에서는 {mb('url')}가 앞섭니다. 여기서 가장 느린 그룹은 {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[0]]}와 {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[1]]}로 구성됩니다.",
            f"- URL と query/form のパースでは {mb('url')} が先行します。ここで最も遅いグループは {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[0]]} と {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[1]]} です。",
            f"- {mb('url')} lidera el análisis de URL y query/form. El grupo más lento aquí lo forman {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[0]]} y {D[sorted(ML, key=lambda l: -med[f'{l}:url'])[1]]}.",
        )
    )
    obs.append(
        T(
            f"- В base64 лидирует {mb('base64')}. В HTML-экранировании и проверке UTF-8 лидирует {mb('html')}, а Elixir замыкает эту группу. В HMAC-SHA256 лидирует {mb('hmac')}. В умножении матриц лидирует {mb('matmul')}, а Python замыкает группу с большим отрывом.",
            f"- {mb('base64')} leads base64. {mb('html')} leads HTML escaping and UTF-8 validation, while Elixir closes that group. {mb('hmac')} leads HMAC-SHA256. {mb('matmul')} leads matrix multiplication, while Python closes the group with a wide gap.",
            f"- Το {mb('base64')} προηγείται στο base64. Το {mb('html')} προηγείται στην απόδραση HTML και στην επικύρωση UTF-8, ενώ η Elixir κλείνει εκείνη την ομάδα. Το {mb('hmac')} προηγείται στο HMAC-SHA256. Το {mb('matmul')} προηγείται στον πολλαπλασιασμό πινάκων, ενώ η Python κλείνει την ομάδα με μεγάλη διαφορά.",
            f"- 在 base64 中，{mb('base64')} 领先。在 HTML 转义和 UTF-8 验证中，{mb('html')} 领先，Elixir 排在该集团末尾。在 HMAC-SHA256 中，{mb('hmac')} 领先。在矩阵乘法中，{mb('matmul')} 领先，Python 以较大差距垫底。",
            f"- base64에서는 {mb('base64')}가 앞섭니다. HTML 이스케이프와 UTF-8 검증에서는 {mb('html')}가 앞서고 Elixir가 그 그룹을 마칩니다. HMAC-SHA256에서는 {mb('hmac')}가 앞섭니다. 행렬 곱셈에서는 {mb('matmul')}가 앞서고 Python이 큰 차이로 그룹을 마칩니다.",
            f"- base64 では {mb('base64')} が先行します。HTML エスケープと UTF-8 検証では {mb('html')} が先行し、Elixir がそのグループを締めます。HMAC-SHA256 では {mb('hmac')} が先行します。行列乗算では {mb('matmul')} が先行し、Python が大きな差でグループを締めます。",
            f"- {mb('base64')} lidera base64. {mb('html')} lidera el escape HTML y la validación UTF-8, mientras que Elixir cierra ese grupo. {mb('hmac')} lidera HMAC-SHA256. {mb('matmul')} lidera la multiplicación de matrices, mientras que Python cierra el grupo con una gran diferencia.",
        )
    )
    aes_ok_ru = "совпал" if micro_checksum("aesgcm")[0] else "не совпал"
    aes_ok_en = "matched" if micro_checksum("aesgcm")[0] else "did not match"
    aes_ok_zh = "一致" if micro_checksum("aesgcm")[0] else "不一致"
    aes_ok_ko = "일치했습니다" if micro_checksum("aesgcm")[0] else "일치하지 않았습니다"
    aes_ok_ja = "一致しました" if micro_checksum("aesgcm")[0] else "一致しませんでした"
    aes_ok_el = "ταίριαξε" if micro_checksum("aesgcm")[0] else "δεν ταίριαξε"
    aes_ok_es = "coincidió" if micro_checksum("aesgcm")[0] else "no coincidió"
    obs.append(
        T(
            f"- В AES-256-GCM лидирует {mb('aesgcm')}. Deno замыкает группу с большим отрывом от остальных реализаций. Go, OpenSSL, .NET, JVM и Bun используют аппаратный AES. RustCrypto `aes-gcm` в этой сборке на arm64 идёт программным путём. Контрольная сумма тега {aes_ok_ru} у всех реализаций.",
            f"- {mb('aesgcm')} leads AES-256-GCM. Deno closes the group with a wide gap behind the other implementations. Go, OpenSSL, .NET, JVM and Bun use hardware AES. RustCrypto `aes-gcm` in this build on arm64 takes the software path. The tag checksum {aes_ok_en} for every implementation.",
            f"- Το {mb('aesgcm')} προηγείται στο AES-256-GCM. Η Deno κλείνει την ομάδα με μεγάλη διαφορά πίσω από τις άλλες υλοποιήσεις. Οι Go, OpenSSL, .NET, JVM και Bun χρησιμοποιούν υλικό AES. Το RustCrypto `aes-gcm` σε αυτή την κατασκευή στο arm64 ακολουθεί τη διαδρομή λογισμικού. Το άθροισμα ελέγχου ετικέτας {aes_ok_el} για κάθε υλοποίηση.",
            f"- 在 AES-256-GCM 中，{mb('aesgcm')} 领先。Deno 与其他实现拉开较大差距排在末尾。Go、OpenSSL、.NET、JVM 和 Bun 使用硬件 AES。此构建中的 RustCrypto `aes-gcm` 在 arm64 上走软件路径。所有实现的标签校验和{aes_ok_zh}。",
            f"- AES-256-GCM에서는 {mb('aesgcm')}가 앞섭니다. Deno는 나머지 구현보다 큰 차이로 그룹을 마칩니다. Go, OpenSSL, .NET, JVM, Bun은 하드웨어 AES를 사용합니다. 이 빌드에서 RustCrypto `aes-gcm`은 arm64에서 소프트웨어 경로를 택합니다. 모든 구현의 태그 체크섬이 {aes_ok_ko}.",
            f"- AES-256-GCM では {mb('aesgcm')} が先行します。Deno はその他の実装から大きな差を開いてグループを締めます。Go、OpenSSL、.NET、JVM、Bun はハードウェア AES を使います。このビルドの RustCrypto `aes-gcm` は arm64 でソフトウェア経路を取ります。すべての実装でタグチェックサムが{aes_ok_ja}。",
            f"- {mb('aesgcm')} lidera AES-256-GCM. Deno cierra el grupo con una gran diferencia respecto a las demás implementaciones. Go, OpenSSL, .NET, JVM y Bun usan AES por hardware. RustCrypto `aes-gcm` en esta compilación en arm64 sigue la ruta de software. La suma de verificación de la etiqueta {aes_ok_es} para cada implementación.",
        )
    )
    bro_ok_ru = "совпала" if micro_checksum("brotli")[0] else "не совпала"
    bro_ok_en = "matched" if micro_checksum("brotli")[0] else "did not match"
    bro_ok_zh = "一致" if micro_checksum("brotli")[0] else "不一致"
    bro_ok_ko = "일치했습니다" if micro_checksum("brotli")[0] else "일치하지 않았습니다"
    bro_ok_ja = "一致しました" if micro_checksum("brotli")[0] else "一致しませんでした"
    bro_ok_el = "ταίριαξε" if micro_checksum("brotli")[0] else "δεν ταίριαξε"
    bro_ok_es = "coincidió" if micro_checksum("brotli")[0] else "no coincidió"
    obs.append(
        T(
            f"- В Brotli q4 лидирует {mb('brotli')}, следом Bun JIT. Go замыкает группу с большим отрывом. Bun и Bun AOT выдают сжатый результат крупнее остальных реализаций. Контрольная сумма FNV-1a распакованного вывода {bro_ok_ru} у всех реализаций. Node и Deno идут через `node:zlib`. Go использует порт `andybalholm/brotli` на чистом Go без CGO, и эта реализация платит за программный путь.",
            f"- Bun AOT leads Brotli q4, followed by Bun JIT. Go closes the group with a wide gap. Bun and Bun AOT emit a larger compressed payload than the other implementations. The FNV-1a checksum of the decompressed output {bro_ok_en} for every implementation. Node and Deno go through `node:zlib`. Go uses the `andybalholm/brotli` port in pure Go without CGO, and that implementation pays for the software path.",
            f"- Το {mb('brotli')} προηγείται στο Brotli q4, ακολουθούμενο από το Bun JIT. Η Go κλείνει την ομάδα με μεγάλη διαφορά. Οι Bun και Bun AOT εκπέμπουν μεγαλύτερο συμπιεσμένο φορτίο από τις άλλες υλοποιήσεις. Το άθροισμα ελέγχου FNV-1a της αποσυμπιεσμένης εξόδου {bro_ok_el} για κάθε υλοποίηση. Οι Node και Deno περνούν από το `node:zlib`. Η Go χρησιμοποιεί τη θύρα `andybalholm/brotli` σε καθαρή Go χωρίς CGO και αυτή η υλοποίηση πληρώνει για τη διαδρομή λογισμικού.",
            f"- 在 Brotli q4 中，{mb('brotli')} 领先，其次是 Bun JIT。Go 以较大差距垫底。Bun 与 Bun AOT 的压缩结果比其他实现更大。所有实现的解压输出 FNV-1a 校验和均{bro_ok_zh}。Node 与 Deno 通过 `node:zlib`。Go 使用纯 Go 无 CGO 的 `andybalholm/brotli` 移植，为软件路径付出代价。",
            f"- Brotli q4에서는 {mb('brotli')}가 앞서고 그다음 Bun JIT가 이어집니다. Go가 큰 차이로 그룹을 마칩니다. Bun과 Bun AOT는 나머지 구현보다 큰 압축 결과를 냅니다. 모든 구현의 압축 해제 출력 FNV-1a 체크섬이 {bro_ok_ko}. Node와 Deno는 `node:zlib`를 거칩니다. Go는 CGO 없는 순수 Go 포트 `andybalholm/brotli`를 사용하며 소프트웨어 경로의 비용을 냅니다.",
            f"- Brotli q4 では {mb('brotli')} が先行し、次に Bun JIT が続きます。Go が大きな差でグループを締めます。Bun と Bun AOT はその他の実装より大きな圧縮結果を出します。すべての実装で解凍出力の FNV-1a チェックサムが{bro_ok_ja}。Node と Deno は `node:zlib` を通ります。Go は CGO なしの純粋 Go ポート `andybalholm/brotli` を使い、ソフトウェア経路のコストを払います。",
            f"- Bun AOT lidera Brotli q4, seguido de Bun JIT. Go cierra el grupo con una gran diferencia. Bun y Bun AOT emiten un resultado comprimido mayor que las demás implementaciones. La suma de verificación FNV-1a de la salida descomprimida {bro_ok_es} para cada implementación. Node y Deno pasan por `node:zlib`. Go usa el puerto `andybalholm/brotli` en Go puro sin CGO, y esa implementación paga el coste de la ruta de software.",
        )
    )
    gz_ok_ru = "совпала" if micro_checksum("gzip")[0] else "не совпала"
    gz_ok_en = "matched" if micro_checksum("gzip")[0] else "did not match"
    gz_ok_zh = "一致" if micro_checksum("gzip")[0] else "不一致"
    gz_ok_ko = "일치했습니다" if micro_checksum("gzip")[0] else "일치하지 않았습니다"
    gz_ok_ja = "一致しました" if micro_checksum("gzip")[0] else "一致しませんでした"
    gz_ok_el = "ταίριαξε" if micro_checksum("gzip")[0] else "δεν ταίριαξε"
    gz_ok_es = "coincidió" if micro_checksum("gzip")[0] else "no coincidió"
    obs.append(
        T(
            f"- В gzip лидирует {mb('gzip')}, следом Bun JIT и C#. Go замыкает группу. Реализации задают уровень сжатия явно там, где API это позволяет. C# использует только `CompressionLevel.Optimal`. Сжатые размеры по языкам лежат в таблице micro. Контрольная сумма FNV-1a распакованного вывода {gz_ok_ru} у всех реализаций.",
            f"- {mb('gzip')} leads gzip, followed by Bun JIT and C#. Go closes the group. Implementations set the compression level explicitly where the API allows it. C# uses only `CompressionLevel.Optimal`. Compressed sizes per language are in the micro table. The FNV-1a checksum of the decompressed output {gz_ok_en} for every implementation.",
            f"- Το {mb('gzip')} προηγείται στο gzip, ακολουθούμενο από τα Bun JIT και C#. Η Go κλείνει την ομάδα. Οι υλοποιήσεις ορίζουν ρητά το επίπεδο συμπίεσης όπου το API το επιτρέπει. Η C# χρησιμοποιεί μόνο το `CompressionLevel.Optimal`. Τα συμπιεσμένα μεγέθη ανά γλώσσα βρίσκονται στον πίνακα micro. Το άθροισμα ελέγχου FNV-1a της αποσυμπιεσμένης εξόδου {gz_ok_el} για κάθε υλοποίηση.",
            f"- 在 gzip 中，{mb('gzip')} 领先，其次是 Bun JIT 和 C#。Go 排在末尾。各实现都在 API 允许时显式设置压缩级别。C# 只使用 `CompressionLevel.Optimal`。各语言的压缩大小见 micro 表格。所有实现的解压输出 FNV-1a 校验和均{gz_ok_zh}。",
            f"- gzip에서는 {mb('gzip')}가 앞서고 그다음 Bun JIT와 C#가 이어집니다. Go가 그룹을 마칩니다. 구현은 API가 허용하는 곳에서 압축 수준을 명시적으로 설정합니다. C#는 `CompressionLevel.Optimal`만 사용합니다. 언어별 압축 크기는 micro 표에 있습니다. 모든 구현의 압축 해제 출력 FNV-1a 체크섬이 {gz_ok_ko}.",
            f"- gzip では {mb('gzip')} が先行し、次に Bun JIT と C# が続きます。Go がグループを締めます。実装は API が許す箇所で圧縮レベルを明示的に設定します。C# は `CompressionLevel.Optimal` のみを使います。言語別の圧縮サイズは micro 表にあります。すべての実装で解凍出力の FNV-1a チェックサムが{gz_ok_ja}。",
            f"- {mb('gzip')} lidera gzip, seguido de Bun JIT y C#. Go cierra el grupo. Las implementaciones fijan el nivel de compresión de forma explícita cuando la API lo permite. C# usa solo `CompressionLevel.Optimal`. Los tamaños comprimidos por lenguaje están en la tabla micro. La suma de verificación FNV-1a de la salida descomprimida {gz_ok_es} para cada implementación.",
        )
    )

    # 14 media real
    md = order("media")
    med_cpu_sorted = sorted(L, key=lambda l: m(l, "media")["cpu_ms_per_req"])
    obs.append(
        T(
            f"- В media MinIO служит узким местом, поэтому пропускная способность реализаций сближается. Лидируют {', '.join(D[l] for l in md[:2])}. Замыкает группу {bot('media')}. Все реализации записывают одинаковый объект в `media`. Самый низкий расход CPU приложения на запрос показывает {D[med_cpu_sorted[0]]}. SDK-клиенты добавляют к расходу CPU заметную долю. В этом сценарии: {noerr('media')}.",
            f"- MinIO acts as the bottleneck in media, so implementation throughput converges. {', '.join(D[l] for l in md[:2])} lead the group. {bot('media')} closes the group. Every implementation writes the same object to `media`. {D[med_cpu_sorted[0]]} shows the lowest application CPU per request. SDK clients add a noticeable share to CPU usage. This scenario ran with {noerr('media')}.",
            f"- Το MinIO λειτουργεί ως συμφόρηση στο `media`, οπότε η απόδοση των υλοποιήσεων συγκλίνει. Προηγείται η ομάδα {', '.join(D[l] for l in md[:2])}. Το {bot('media')} κλείνει την ομάδα. Κάθε υλοποίηση γράφει το ίδιο αντικείμενο στο `media`. Το {D[med_cpu_sorted[0]]} παρουσιάζει τη χαμηλότερη CPU εφαρμογής ανά αίτημα. Οι πελάτες SDK προσθέτουν ένα αισθητό μερίδιο στη χρήση CPU. Αυτό το σενάριο εκτελέστηκε με {noerr('media')}.",
            f"- 在 media 中，MinIO 构成瓶颈，因此各实现的吞吐量趋于收敛。{', '.join(D[l] for l in md[:2])} 领先该集团。{bot('media')} 排在末尾。所有实现都向 `media` 写入同一对象。{D[med_cpu_sorted[0]]} 的每请求应用 CPU 消耗最低。SDK 客户端在 CPU 消耗中占显著份额。该场景运行结果：{noerr('media')}。",
            f"- media에서는 MinIO가 병목이라 구현 처리량이 수렴합니다. {', '.join(D[l] for l in md[:2])}가 그룹을 이끕니다. {bot('media')}가 그룹을 마칩니다. 모든 구현이 `media`에 동일한 객체를 씁니다. 요청당 가장 낮은 애플리케이션 CPU 사용량은 {D[med_cpu_sorted[0]]}가 보입니다. SDK 클라이언트는 CPU 사용량에 눈에 띄는 비중을 더합니다. 이 시나리오는 {noerr('media')} 상태로 실행됐습니다.",
            f"- media では MinIO がボトルネックとなり、実装のスループットが収束します。{', '.join(D[l] for l in md[:2])} がグループをリードします。{bot('media')} がグループを締めます。すべての実装が `media` に同じオブジェクトを書きます。リクエストあたり最も低いアプリケーション CPU 使用量を示すのは {D[med_cpu_sorted[0]]} です。SDK クライアントは CPU 使用量に目に見える割合を加えます。このシナリオは {noerr('media')} の状態で実行されました。",
            f"- MinIO actúa como cuello de botella en media, así que el rendimiento de las implementaciones converge. {', '.join(D[l] for l in md[:2])} lideran el grupo. {bot('media')} cierra el grupo. Cada implementación escribe el mismo objeto en `media`. {D[med_cpu_sorted[0]]} muestra la menor CPU de aplicación por solicitud. Los clientes SDK añaden una parte notable al uso de CPU. Este escenario se ejecutó con {noerr('media')}.",
        )
    )

    # 15 step-load
    rp = sorted(L, key=lambda l: -(d[l].get("ramp", {}).get("max_clean_rps", 0) or 0))
    obs.append(
        T(
            f"- В step-load наибольший чистый RPS показывает {D[rp[0]]}. Следом идут {', '.join(D[l] for l in rp[1:4])}. Точка отказа наступает на первом шаге, где ошибки или медленные ответы выходят за порог SLA. Список по чистому RPS замыкает {D[rp[-1]]}.",
            f"- {D[rp[0]]} shows the highest clean RPS in step-load, followed by {', '.join(D[l] for l in rp[1:4])}. The breaking point falls on the first step where errors or slow responses cross the SLA threshold. {D[rp[-1]]} closes the clean RPS list in this group.",
            f"- Το {D[rp[0]]} παρουσιάζει το υψηλότερο καθαρό RPS στο step-load, ακολουθούμενο από τα {', '.join(D[l] for l in rp[1:4])}. Το σημείο θραύσης πέφτει στο πρώτο βήμα όπου σφάλματα ή αργές αποκρίσεις υπερβαίνουν το όριο SLA. Το {D[rp[-1]]} κλείνει τη λίστα καθαρού RPS σε αυτή την ομάδα.",
            f"- 在阶梯负载中，{D[rp[0]]} 的无错误 RPS 最高，其次是 {', '.join(D[l] for l in rp[1:4])}。崩溃点落在错误或慢响应首次越过 SLA 阈值的台阶上。{D[rp[-1]]} 排在该无错误 RPS 列表末尾。",
            f"- step-load에서는 {D[rp[0]]}가 가장 높은 클린 RPS를 보이고 그다음 {', '.join(D[l] for l in rp[1:4])}가 이어집니다. 중단 지점은 오류나 느린 응답이 SLA 임계값을 넘는 첫 단계에 있습니다. {D[rp[-1]]}가 이 그룹의 클린 RPS 목록을 마칩니다.",
            f"- step-load では {D[rp[0]]} が最も高いクリーン RPS を示し、次に {', '.join(D[l] for l in rp[1:4])} が続きます。破断点はエラーや遅い応答が SLA しきい値を超える最初のステップにあります。{D[rp[-1]]} がこのグループのクリーン RPS リストを締めます。",
            f"- {D[rp[0]]} muestra el mayor RPS limpio en step-load, seguido de {', '.join(D[l] for l in rp[1:4])}. El punto de ruptura cae en el primer paso en el que los errores o las respuestas lentas superan el umbral SLA. {D[rp[-1]]} cierra la lista de RPS limpio en este grupo.",
        )
    )

    # 16 micro
    ho = sorted(ML, key=lambda l: H[l][0])
    bench_leaders = [
        "fib",
        "sieve",
        "regex",
        "sort",
        "json",
        "spawn",
        "ndjson",
        "alloc",
        "msgpack",
        "lru",
        "ed25519",
        "gzip",
        "sha256",
    ]
    leaders_ru = ", ".join(f"{b}: {mb(b)}" for b in bench_leaders)
    leaders_en = ", ".join(f"{b}: {mb(b)}" for b in bench_leaders)
    obs.append(
        T(
            f"- Micro в Docker на Linux VM: лучшее общее время у {D[ho[0]]}. Следом идут {', '.join(D[l] for l in ho[1:4])}. Список замыкает {D[ho[-1]]}, перед ним идёт {D[ho[-2]]}. Лидеры по отдельным нагрузкам: {leaders_ru}.",
            f"- Micro in Docker on a Linux VM: {D[ho[0]]} shows the best overall time, followed by {', '.join(D[l] for l in ho[1:4])}. {D[ho[-1]]} closes the list, preceded by {D[ho[-2]]}. Leaders by workload: {leaders_en}.",
            f"- Micro σε Docker σε Linux VM: το {D[ho[0]]} παρουσιάζει τον καλύτερο συνολικό χρόνο, ακολουθούμενο από τα {', '.join(D[l] for l in ho[1:4])}. Το {D[ho[-1]]} κλείνει τη λίστα, προηγούμενο του οποίου είναι το {D[ho[-2]]}. Πρωτοπόροι ανά φόρτο εργασίας: {leaders_en}.",
            f"- Linux 虚拟机 Docker 中的 Micro：{D[ho[0]]} 总时间最佳，其次是 {', '.join(D[l] for l in ho[1:4])}。{D[ho[-1]]} 排在末尾，其前是 {D[ho[-2]]}。各工作负载的领先者：{leaders_en}。",
            f"- Linux VM Docker의 Micro: 전체 시간 최고는 {D[ho[0]]}이며 그다음 {', '.join(D[l] for l in ho[1:4])}가 이어집니다. {D[ho[-1]]}가 목록을 마치고 그 앞은 {D[ho[-2]]}입니다. 워크로드별 선두: {leaders_en}.",
            f"- Linux VM の Docker における Micro: 総合最速は {D[ho[0]]} で、次に {', '.join(D[l] for l in ho[1:4])} が続きます。{D[ho[-1]]} がリストを締め、その前は {D[ho[-2]]} です。ワークロード別の先頭: {leaders_en}.",
            f"- Micro en Docker en una VM Linux: {D[ho[0]]} muestra el mejor tiempo total, seguido de {', '.join(D[l] for l in ho[1:4])}. {D[ho[-1]]} cierra la lista, precedido por {D[ho[-2]]}. Líderes por carga de trabajo: {leaders_en}.",
        )
    )

    new_obs = (
        T(
            "## Что показывают замеры\n\n",
            "## What the measurements show\n\n",
            "## Τι δείχνουν οι μετρήσεις\n\n",
            "## 测量结果显示什么\n\n",
            "## 측정 결과가 보여주는 것\n\n",
            "## 測定結果が示すもの\n\n",
            "## Qué muestran las mediciones\n\n",
        )
        + "\n".join(obs)
        + "\n"
    )

    # Winners table
    rows_win = []
    rows_win.append(
        T(
            "| Чистый I/O и БД (`db_read`, `db_write`, `auth`, `cache_read`) | **Bun AOT**: db_read ",
            "| Pure I/O and databases (`db_read`, `db_write`, `auth`, `cache_read`) | **Bun AOT**: db_read ",
            "| Καθαρό I/O και βάσεις δεδομένων (`db_read`, `db_write`, `auth`, `cache_read`) | **Bun AOT**: db_read ",
            "| 纯 I/O 与数据库（`db_read`、`db_write`、`auth`、`cache_read`）| **Bun AOT**：db_read ",
            "| 순수 I/O와 데이터베이스 (`db_read`, `db_write`, `auth`, `cache_read`) | **Bun AOT**: db_read ",
            "| 純粋 I/O とデータベース（`db_read`、`db_write`、`auth`、`cache_read`）| **Bun AOT**: db_read ",
            "| I/O puro y bases de datos (`db_read`, `db_write`, `auth`, `cache_read`) | **Bun AOT**: db_read ",
        )
        + kf(rps("bun-aot", "db_read"))
        + "; **Bun JIT**: db_write "
        + kf(rps("bun", "db_write"))
        + f"; **{D[order('cache_read')[0]]}**: cache_read {kf(rps(order('cache_read')[0], 'cache_read'))}; **{D[order('auth')[0]]}**: auth {kf(rps(order('auth')[0], 'auth'))}{T(' | Bun AOT/JIT: TypeScript/BFF с максимумом RPS; Rust/Go: предсказуемые хвосты, плотность памяти и быстрый auth-flow |', ' | Bun AOT/JIT: TypeScript/BFF with maximum RPS; Rust/Go: predictable tails, memory density and a fast auth flow |', ' | Bun AOT/JIT: TypeScript/BFF με μέγιστο RPS; Rust/Go: προβλέψιμες ουρές, πυκνότητα μνήμης και γρήγορη ροή auth |', ' | Bun AOT/JIT：追求最高 RPS 的 TypeScript/BFF；Rust/Go：可预测的尾延迟、内存密度与快速 auth 流程 |', ' | Bun AOT/JIT: 최대 RPS를 노리는 TypeScript/BFF; Rust/Go: 예측 가능한 꼬리, 메모리 밀도, 빠른 auth 흐름 |', ' | Bun AOT/JIT: 最大 RPS を狙う TypeScript/BFF; Rust/Go: 予測可能な末尾、メモリ密度、速い auth フロー |', ' | Bun AOT/JIT: TypeScript/BFF con RPS máximo; Rust/Go: colas predecibles, densidad de memoria y un flujo auth rápido |')}"
    )
    mix = order("mixed")
    rows_win.append(
        f"{T('| Mixed 70/15/10/5 и устойчивость к хвостам | **Rust** ', '| Mixed 70/15/10/5 and tail resilience | **Rust** ', '| Mixed 70/15/10/5 και ανθεκτικότητα ουράς | **Rust** ', '| Mixed 70/15/10/5 与尾延迟韧性 | **Rust** ', '| Mixed 70/15/10/5와 꼬리 회복력 | **Rust** ', '| Mixed 70/15/10/5 と末尾耐性 | **Rust** ', '| Mixto 70/15/10/5 y resiliencia de cola | **Rust** ')}{kf(rps('rust', 'mixed'))} {T('(деградация ', '(degradation ', '(υποβάθμιση ', '（退化 ', '(저하 ', '（劣化 ', '(degradación ')}{deg('rust'):.2f}×), **Bun AOT** {kf(rps('bun-aot', 'mixed'))} ({deg('bun-aot'):.2f}×), **Go** {kf(rps('go', 'mixed'))} ({deg('go'):.2f}×), **Bun JIT** {kf(rps('bun', 'mixed'))} ({deg('bun'):.2f}×){T(' | Rust/Go: плотный прод; Bun: максимум throughput на JS-рантайме |', ' | Rust/Go: dense production; Bun: maximum throughput on a JS runtime |', ' | Rust/Go: πυκνή παραγωγή; Bun: μέγιστη απόδοση σε χρόνο εκτέλεσης JS |', ' | Rust/Go：紧凑的生产负载；Bun：在 JS 运行时上追求最高吞吐量 |', ' | Rust/Go: 촘촘한 프로덕션; Bun: JS 런타임에서 최대 처리량 |', ' | Rust/Go: 密な本番負荷; Bun: JS ランタイムで最大スループット |', ' | Rust/Go: producción compacta; Bun: rendimiento máximo en un runtime JS |')}"
    )
    rows_win.append(
        f"{T('| SQL pipeline, stream, parse | ', '| SQL pipeline, stream, parse | ', '| SQL pipeline, stream, parse | ', '| SQL pipeline、stream、parse | ', '| SQL pipeline, stream, parse | ', '| SQL pipeline、stream、parse | ', '| SQL pipeline, stream, parse | ')}**Go**: `pipeline20` {num(rps('go', 'pipeline20'))} (p99 {m('go', 'pipeline20')['p99_ms']:.0f} {MS}), stream {kf(rps('go', 'stream'))}, parse {kf(rps('go', 'parse'))}; C# `NpgsqlBatch` {num(rps('csharp', 'pipeline20'))}; Bun AOT parse {kf(rps('bun-aot', 'parse'))}{T(' | Go: универсальный I/O+CPU бэкенд и потоковая обработка |', ' | Go: a universal I/O+CPU backend and streaming processing |', ' | Go: καθολικό backend I/O+CPU και επεξεργασία ροής |', ' | Go：通用 I/O+CPU 后端与流式处理 |', ' | Go: 범용 I/O+CPU 백엔드와 스트리밍 처리 |', ' | Go: 汎用 I/O+CPU バックエンドとストリーミング処理 |', ' | Go: un backend universal de I/O+CPU y procesamiento en streaming |')}"
    )
    rows_win.append(
        f"{T('| QR PNG, bcrypt, Argon2id | QR: ', '| QR PNG, bcrypt, Argon2id | QR: ', '| QR PNG, bcrypt, Argon2id | QR: ', '| QR PNG、bcrypt、Argon2id | QR：', '| QR PNG, bcrypt, Argon2id | QR: ', '| QR PNG、bcrypt、Argon2id | QR: ', '| QR PNG, bcrypt, Argon2id | QR: ')}**{D[order('qr')[0]]}** {kf(rps(order('qr')[0], 'qr'))}, {D[order('qr')[1]]} {kf(rps(order('qr')[1], 'qr'))}, Bun AOT {kf(rps('bun-aot', 'qr'))}. Argon2id: **{D[order('argon2')[0]]}** {m(order('argon2')[0], 'argon2')['rps']:.1f} rps, {D[order('argon2')[1]]} {m(order('argon2')[1], 'argon2')['rps']:.1f}, {D[order('argon2')[2]]} {m(order('argon2')[2], 'argon2')['rps']:.1f}; bcrypt: {D[pw[0]]} {m(pw[0], 'password')['rps']:.1f}, {D[pw[1]]} {m(pw[1], 'password')['rps']:.1f}{T(' | Rust/Elixir: QR/крипто/CPU; Bun: нативные password-модули |', ' | Rust/Elixir: QR/crypto/CPU; Bun: native password modules |', ' | Rust/Elixir: QR/κρυπτογραφία/CPU; Bun: εγγενείς μονάδες password |', ' | Rust/Elixir：QR/密码学/CPU；Bun：原生 password 模块 |', ' | Rust/Elixir: QR/암호/CPU; Bun: 네이티브 password 모듈 |', ' | Rust/Elixir: QR/暗号/CPU; Bun: ネイティブ password モジュール |', ' | Rust/Elixir: QR/cripto/CPU; Bun: módulos nativos de password |')}"
    )
    rows_win.append(
        f"{T('| Upload и Media S3+PG | Upload: ', '| Upload and Media S3+PG | Upload: ', '| Upload και Media S3+PG | Upload: ', '| Upload 与 Media S3+PG | Upload：', '| Upload와 Media S3+PG | Upload: ', '| Upload と Media S3+PG | Upload: ', '| Upload y Media S3+PG | Upload: ')}**{D[order('upload')[0]]}** {kf(rps(order('upload')[0], 'upload'))}, {D[order('upload')[1]]} {kf(rps(order('upload')[1], 'upload'))}, {D[order('upload')[2]]} {kf(rps(order('upload')[2], 'upload'))}; Media (MinIO 1 vCPU): **{D[md[0]]}** {num(rps(md[0], 'media'))}, {D[md[1]]} {num(rps(md[1], 'media'))}, {D[md[2]]} {num(rps(md[2], 'media'))}{T(' RPS (диапазон ', ' RPS (range ', ' RPS (εύρος ', ' RPS（范围 ', ' RPS (범위 ', ' RPS（範囲 ', ' RPS (rango ')}{num(rps(md[-1], 'media'))}–{num(rps(md[0], 'media'))}){T(' | Bun: upload/media; Rust/Go: быстрый multipart и предсказуемость |', ' | Bun: upload/media; Rust/Go: fast multipart and predictability |', ' | Bun: upload/media; Rust/Go: γρήγορο multipart και προβλεψιμότητα |', ' | Bun：upload/media；Rust/Go：快速 multipart 与可预测性 |', ' | Bun: upload/media; Rust/Go: 빠른 multipart와 예측 가능성 |', ' | Bun: upload/media; Rust/Go: 速い multipart と予測可能性 |', ' | Bun: upload/media; Rust/Go: multipart rápido y previsibilidad |')}"
    )
    rows_win.append(
        T(
            "| Step-load / точка отказа (SLA 100 мс) | ",
            "| Step-load / breaking point (SLA 100 ms) | ",
            "| Step-load / σημείο θραύσης (SLA 100 ms) | ",
            "| 阶梯负载 / 崩溃点（SLA 100 ms）| ",
            "| Step-load / 중단 지점 (SLA 100 ms) | ",
            "| Step-load / 破断点（SLA 100 ms）| ",
            "| Step-load / punto de ruptura (SLA 100 ms) | ",
        )
        + ", ".join(
            (f"**{D[l]}**" if i == 0 else D[l])
            + f" {(d[l].get('ramp', {}).get('max_clean_rps', 0) or 0) // 1000}k→{(d[l].get('ramp', {}).get('breaking_rps', 0) or 0) // 1000}k"
            for i, l in enumerate(rp[:6])
        )
        + T(
            " | Bun: пиковый RPS; Rust/Go: предсказуемая деградация; PHP/Deno раньше упираются в насыщение |",
            " | Bun: peak RPS; Rust/Go: predictable degradation; PHP/Deno saturate earlier |",
            " | Bun: μέγιστο RPS; Rust/Go: προβλέψιμη υποβάθμιση; τα PHP/Deno κορεσθούν νωρίτερα |",
            " | Bun：峰值 RPS；Rust/Go：可预测的退化；PHP/Deno 更早饱和 |",
            " | Bun: 피크 RPS; Rust/Go: 예측 가능한 저하; PHP/Deno는 더 일찍 포화합니다 |",
            " | Bun: ピーク RPS; Rust/Go: 予測可能な劣化; PHP/Deno は早く飽和します |",
            " | Bun: RPS pico; Rust/Go: degradación predecible; PHP/Deno se saturan antes |",
        )
    )
    rows_win.append(
        T(
            "| Transfer FOR UPDATE (10 горячих счетов) | ",
            "| Transfer FOR UPDATE (10 hot accounts) | ",
            "| Transfer FOR UPDATE (10 θερμοί λογαριασμοί) | ",
            "| Transfer FOR UPDATE（10 个热点账户）| ",
            "| Transfer FOR UPDATE (핫 계좌 10개) | ",
            "| Transfer FOR UPDATE（ホット口座 10件）| ",
            "| Transfer FOR UPDATE (10 cuentas calientes) | ",
        )
        + ", ".join(
            (f"**{D[l]}**" if i == 0 else D[l]) + f" {num(rps(l, 'transfer'))}"
            for i, l in enumerate(tr[:5])
        )
        + T(
            " | Rust/Go: близкий потолок блокировок PostgreSQL; PHP-вариант FrankenPHP конкурентоспособен |",
            " | Rust/Go: a similar PostgreSQL lock ceiling; the FrankenPHP PHP variant is competitive |",
            " | Rust/Go: παρεμφερές όριο κλειδώματος PostgreSQL; η παραλλαγή PHP FrankenPHP είναι ανταγωνιστική |",
            " | Rust/Go：相近的 PostgreSQL 锁上限；FrankenPHP 的 PHP 变体具有竞争力 |",
            " | Rust/Go: 비슷한 PostgreSQL 잠금 천장; FrankenPHP PHP 변형도 경쟁력이 있습니다 |",
            " | Rust/Go: 似た PostgreSQL ロック上限; FrankenPHP の PHP バリアントも競争力があります |",
            " | Rust/Go: un techo similar de bloqueos de PostgreSQL; la variante PHP con FrankenPHP es competitiva |",
        )
    )
    cold_order = sorted(L, key=lambda l: d[l]["cold_start_ms"])
    idle_order = sorted(L, key=lambda l: d[l]["idle_anon_mib"])
    rows_win.append(
        T(
            "| Память и холодный старт | idle: ",
            "| Memory and cold start | idle: ",
            "| Μνήμη και ψυχρή εκκίνηση | idle: ",
            "| 内存与冷启动 | idle：",
            "| 메모리와 콜드 스타트 | idle: ",
            "| メモリとコールドスタート | idle: ",
            "| Memoria y arranque en frío | idle: ",
        )
        + ", ".join(
            (f"**{D[l]}**" if i == 0 else D[l]) + f" {d[l]['idle_anon_mib']:.1f} MiB"
            for i, l in enumerate(idle_order[:4])
        )
        + f"; cold start: {D[cold_order[0]]} {d[cold_order[0]]['cold_start_ms']:.0f} {MS} {T('(лучший)', '(best)', '(καλύτερη)', '（最佳）', '(최고)', '（最良）', '(el mejor)')}, {D[cold_order[1]]} {d[cold_order[1]]['cold_start_ms']:.0f}; QR peak Rust {m('rust', 'qr')['peak_anon_mib']:.1f} MiB{T(' | Rust/Go/Kotlin: плотные K8s-поды и жёсткие лимиты 512 MiB |', ' | Rust/Go/Kotlin: dense K8s pods and tight 512 MiB limits |', ' | Rust/Go/Kotlin: πυκνά pods K8s και αυστηρά όρια 512 MiB |', ' | Rust/Go/Kotlin：紧凑的 K8s Pod 与严格的 512 MiB 限额 |', ' | Rust/Go/Kotlin: 촘촘한 K8s 포드와 엄격한 512 MiB 한도 |', ' | Rust/Go/Kotlin: 密な K8s ポッドと厳しい 512 MiB 制限 |', ' | Rust/Go/Kotlin: pods K8s compactos y límites estrictos de 512 MiB |')}"
    )
    rows_win.append(
        T(
            "| Micro CPU/CLI (hyperfine wall) | ",
            "| Micro CPU/CLI (hyperfine wall) | ",
            "| Micro CPU/CLI (hyperfine wall) | ",
            "| Micro CPU/CLI（hyperfine 墙上时间）| ",
            "| Micro CPU/CLI (hyperfine wall) | ",
            "| Micro CPU/CLI（hyperfine ウォール）| ",
            "| Micro CPU/CLI (hyperfine wall) | ",
        )
        + ", ".join(
            (f"**{D[l]}**" if i == 0 else D[l]) + f" {H[l][0]:.3f} {SEC}"
            for i, l in enumerate(ho[:6])
        )
        + f"; NDJSON {D[micro_best('ndjson')[1]]} {med[micro_best('ndjson')[1] + ':ndjson']:.0f} {MS}{T('; checksums 25/25 | Bun AOT: CPU/CLI; Rust: предсказуемый CPU и память |', '; checksums 25/25 | Bun AOT: CPU/CLI; Rust: predictable CPU and memory |', '; αθροίσματα ελέγχου 25/25 | Bun AOT: CPU/CLI; Rust: προβλέψιμη CPU και μνήμη |', '；校验和 25/25 | Bun AOT：CPU/CLI；Rust：可预测的 CPU 与内存 |', '; 체크섬 25/25 | Bun AOT: CPU/CLI; Rust: 예측 가능한 CPU와 메모리 |', '; チェックサム 25/25 | Bun AOT: CPU/CLI; Rust: 予測可能な CPU とメモリ |', '; sumas de verificación 25/25 | Bun AOT: CPU/CLI; Rust: CPU y memoria predecibles |')}"
    )
    rows_win.append(
        f"{T('| Корпоративные стеки | **C#**: ', '| Enterprise stacks | **C#**: ', '| Εταιρικές στοίβες | **C#**: ', '| 企业技术栈 | **C#**：', '| 엔터프라이즈 스택 | **C#**: ', '| エンタープライズスタック | **C#**: ', '| Pilas empresariales | **C#**: ')}auth {kf(rps('csharp', 'auth'))}, cache_read {kf(rps('csharp', 'cache_read'))}, QR {kf(rps('csharp', 'qr'))}, pipeline20 {num(rps('csharp', 'pipeline20'))}; **Java**: mixed {kf(rps('java', 'mixed'))}, sweep c=1000 {kf(sw1000('java')['rps'])}, auth {kf(rps('java', 'auth'))}{T(' | C#/.NET: Windows/Azure/K8s с .NET-командой; Java: существующая JVM-инфраструктура |', ' | C#/.NET: Windows/Azure/K8s with a .NET team; Java: existing JVM infrastructure |', ' | C#/.NET: Windows/Azure/K8s με ομάδα .NET; Java: υπάρχουσα υποδομή JVM |', ' | C#/.NET：有 .NET 团队的 Windows/Azure/K8s；Java：现有 JVM 基础设施 |', ' | C#/.NET: .NET 팀을 갖춘 Windows/Azure/K8s; Java: 기존 JVM 인프라 |', ' | C#/.NET: .NET チームを持つ Windows/Azure/K8s; Java: 既存の JVM インフラ |', ' | C#/.NET: Windows/Azure/K8s con un equipo .NET; Java: infraestructura JVM existente |')}"
    )
    win_table = (
        T(
            "## Какой стек где выигрывает\n\n| Класс задачи / сценарий | Кто выигрывает в текущем прогоне | Кому выбирать |\n|---|---|---|\n",
            "## Which stack wins where\n\n| Task class / scenario | Who wins in the current run | Who should choose it |\n|---|---|---|\n",
            "## Ποια στοίβα κερδίζει πού\n\n| Κλάση εργασίας / σενάριο | Ποιος κερδίζει στην τρέχουσα εκτέλεση | Ποιος πρέπει να την επιλέξει |\n|---|---|---|\n",
            "## 各技术栈在何处胜出\n\n| 任务类别 / 场景 | 本次运行中的胜出者 | 应如何选择 |\n|---|---|---|\n",
            "## 어떤 스택이 어디서 승리하는가\n\n| 작업 클래스 / 시나리오 | 이번 실행의 승자 | 선택 대상 |\n|---|---|---|\n",
            "## どのスタックがどこで勝つか\n\n| タスククラス / シナリオ | 今回の実行での勝者 | 選ぶべき対象 |\n|---|---|---|\n",
            "## Qué pila gana dónde\n\n| Clase de tarea / escenario | Quién gana en la ejecución actual | Quién debería elegirla |\n|---|---|---|\n",
        )
        + "\n".join(rows_win)
        + "\n\n"
    )

    # Parity
    ref_cpu = m("rust", "mixed")["cpu_ms_per_req"]
    ref_peak = max(m("rust", "mixed")["peak_anon_mib"], 0.1)
    ref_post = e("rust", "mixed").get("post_anon_mib") or ref_peak
    ref_idle = d["rust"].get("idle_anon_mib") or 0.0
    ref_inc = max(ref_peak - ref_idle, 0.5)
    par = []
    for l in L:
        mm = m(l, "mixed")
        if "cpu_ms_per_req" not in mm:
            continue
        post = e(l, "mixed").get("post_anon_mib")
        cx = mm["cpu_ms_per_req"] / ref_cpu
        _inc = mm["peak_anon_mib"] - (d[l].get("idle_anon_mib") or 0.0)
        rx = _inc / ref_inc if _inc > 0 else None
        idx = (cx * rx) ** 0.5 if rx is not None else None
        par.append((idx, l, mm, post, cx, rx))
    par.sort(key=lambda t: (t[0] is None, t[0] or 0.0))

    def prow(l, mm, post, cx, rx, idx, bold=False):
        nm = f"**{D[l]}**" if bold else D[l]
        ix = (f"**{idx:.2f}×**" if bold else f"{idx:.2f}×") if idx is not None else "—"
        post_s = f"{post:.1f}" if post is not None else "—"
        rx_s = f"{rx:.2f}×" if rx is not None else "—"
        ix_s = ix
        _pk_s = (
            f"{mm['peak_anon_mib']:.1f}" if mm.get("peak_anon_mib") is not None else "—"
        )
        return f"| {nm} | {mm['cpu_ms_per_req']:.3f} | {cx:.3f}× | {_pk_s} | {rx_s} | {post_s} | {ix_s} |"

    par_rows = [
        prow(l, mm, post, cx, rx, idx, bold=(l == "rust"))
        for idx, l, mm, post, cx, rx in par
    ]
    par_rows.sort(key=lambda x: 0 if x.startswith("| **Rust**") else 1)
    gopost = e("go", "mixed").get("post_anon_mib")
    parity = (
        T(
            "### Паритет ресурсов (CPU × RAM, смешанная нагрузка, Rust = 1.0×)\n\n",
            "### Resource parity (CPU × RAM, mixed load, Rust = 1.0×)\n\n",
            "### Ισοδυναμία πόρων (CPU × RAM, μικτό φορτίο, Rust = 1.0×)\n\n",
            "### 资源等价性（CPU × RAM，混合负载，Rust = 1.0×）\n\n",
            "### 자원 동등성 (CPU × RAM, 혼합 부하, Rust = 1.0×)\n\n",
            "### リソース同等性（CPU × RAM、混合負荷、Rust = 1.0×）\n\n",
            "### Paridad de recursos (CPU × RAM, carga mixta, Rust = 1.0×)\n\n",
        )
        + T(
            "Метрика: `CPU× = cpu_ms_per_req / Rust`, `RAM× = (peak − idle) / Rust (peak − idle)`, индекс `√(CPU× · RAM×)` (меньше: лучше). Post-load: анонимная память через 2 с после нагрузки. Пик Go включает арены, которые остаются после Argon2id.",
            "Metric: `CPU× = cpu_ms_per_req / Rust`, `RAM× = (peak − idle) / Rust (peak − idle)`, index `√(CPU× · RAM×)` (lower is better). Post-load means anonymous memory 2 s after the load. Go peak includes arenas retained after Argon2id.",
            "Μέτρηση: `CPU× = cpu_ms_per_req / Rust`, `RAM× = (peak − idle) / Rust (peak − idle)`, δείκτης `√(CPU× · RAM×)` (χαμηλότερη τιμή: καλύτερη). Το post-load σημαίνει ανώνυμη μνήμη 2 δευτ. μετά το φορτίο. Η μέγιστη τιμή της Go περιλαμβάνει αρένες που διατηρούνται μετά το Argon2id.",
            "指标：`CPU× = cpu_ms_per_req / Rust`、`RAM× = (peak − idle) / Rust (peak − idle)`、指数 `√(CPU× · RAM×)`（越小越好）。负载后指负载结束 2 秒后的匿名内存。Go 的峰值包含 Argon2id 后保留的竞技场。",
            "지표: `CPU× = cpu_ms_per_req / Rust`, `RAM× = (peak − idle) / Rust (peak − idle)`, 지수 `√(CPU× · RAM×)` (낮을수록 좋음). 부하 후란 부하 종료 2초 뒤의 익명 메모리입니다. Go 피크에는 Argon2id 이후 유지되는 아레나가 포함됩니다.",
            "指標: `CPU× = cpu_ms_per_req / Rust`、`RAM× = (peak − idle) / Rust (peak − idle)`、指数 `√(CPU× · RAM×)`（小さいほど良い）。負荷後は負荷終了2秒後の匿名メモリです。Go のピークには Argon2id 後に残るアリーナが含まれます。",
            "Métrica: `CPU× = cpu_ms_per_req / Rust`, `RAM× = (peak − idle) / Rust (peak − idle)`, índice `√(CPU× · RAM×)` (menor es mejor). Post-load significa memoria anónima 2 s después de la carga. El pico de Go incluye arenas retenidas tras Argon2id.",
        )
        + "\n\n"
        + T(
            "| Стек | CPU ms/запрос | CPU× | peak anon, MiB | RAM× | post, MiB | Индекс |\n|---|---:|---:|---:|---:|---:|---:|\n",
            "| Stack | CPU ms/request | CPU× | peak anon, MiB | RAM× | post, MiB | Index |\n|---|---:|---:|---:|---:|---:|---:|\n",
            "| Στοίβα | CPU ms/αίτημα | CPU× | peak anon, MiB | RAM× | post, MiB | Δείκτης |\n|---|---:|---:|---:|---:|---:|---:|\n",
            "| 技术栈 | CPU ms/请求 | CPU× | peak anon，MiB | RAM× | post，MiB | 指数 |\n|---|---:|---:|---:|---:|---:|---:|\n",
            "| 스택 | CPU ms/요청 | CPU× | peak anon, MiB | RAM× | post, MiB | 지수 |\n|---|---:|---:|---:|---:|---:|---:|\n",
            "| スタック | CPU ms/リクエスト | CPU× | peak anon、MiB | RAM× | post、MiB | 指数 |\n|---|---:|---:|---:|---:|---:|---:|\n",
            "| Pila | CPU ms/solicitud | CPU× | peak anon, MiB | RAM× | post, MiB | Índice |\n|---|---:|---:|---:|---:|---:|---:|\n",
        )
        + "\n".join(par_rows)
        + "\n\n"
    )

    # Portraits
    port = []
    port.append(
        T(
            "## Портреты стеков\n\n| Стек | Сильные стороны | Слабые места | Где применять |\n|---|---|---|---|",
            "## Stack portraits\n\n| Stack | Strengths | Weaknesses | Where to use |\n|---|---|---|---|",
            "## Πορτρέτα στοίβων\n\n| Στοίβα | Δυνατά σημεία | Αδυναμίες | Πού να χρησιμοποιηθεί |\n|---|---|---|---|",
            "## 技术栈画像\n\n| 技术栈 | 优势 | 劣势 | 适用场景 |\n|---|---|---|---|",
            "## 스택 초상\n\n| 스택 | 강점 | 약점 | 사용처 |\n|---|---|---|---|",
            "## スタックの肖像\n\n| スタック | 強み | 弱み | 使いどころ |\n|---|---|---|---|",
            "## Retratos de las pilas\n\n| Pila | Fortalezas | Debilidades | Dónde usar |\n|---|---|---|---|",
        )
    )
    port.append(
        T(
            "| **Rust** (`axum` + `deadpool-postgres`) | Лидер в auth, cache_read и cache_mixed. Лидер в QR. Силен в `mixed` и transfer. Лучшее общее время в micro. Самая низкая idle RAM и самый быстрый холодный старт в выборке | Порог входа высокий. Разработка медленнее, чем на Go | Шлюзы, криптография, прокси, плотные K8s-поды с жёстким лимитом RAM |",
            "| **Rust** (`axum` + `deadpool-postgres`) | Leader on auth, cache_read and cache_mixed. Leader on QR. Strong on `mixed` and transfer. Best overall time in micro. Lowest idle RAM and fastest cold start in the sample | High entry threshold. Development runs slower than on Go | Gateways, cryptography, proxies, dense K8s pods with tight RAM limits |",
            "| **Rust** (`axum` + `deadpool-postgres`) | Πρωτοπόρος στο auth, στο cache_read και στο cache_mixed. Πρωτοπόρος στο QR. Ισχυρός στο `mixed` και στο transfer. Καλύτερος συνολικός χρόνος στο micro. Χαμηλότερη idle RAM και ταχύτερη ψυχρή εκκίνηση στο δείγμα | Υψηλό κατώφλι εισόδου. Η ανάπτυξη είναι βραδύτερη από ό,τι στην Go | Πύλες, κρυπτογραφία, διαμεσολαβητές, πυκνά pods K8s με αυστηρά όρια RAM |",
            "| **Rust**（`axum` + `deadpool-postgres`）| 在 auth、cache_read 和 cache_mixed 中领先。在 QR 中领先。在 `mixed` 和 transfer 中表现强劲。micro 总时间最佳。样本中空闲内存最低且冷启动最快 | 入门门槛高。开发速度慢于 Go | 网关、密码学、代理，以及 RAM 限额严格的紧凑 K8s Pod |",
            "| **Rust** (`axum` + `deadpool-postgres`) | auth, cache_read, cache_mixed에서 선두. QR 선두. `mixed`와 transfer 강함. micro 전체 시간 최고. 표본 중 가장 낮은 idle RAM과 가장 빠른 콜드 스타트 | 진입 장벽이 높음. 개발이 Go보다 느림 | 게이트웨이, 암호, 프록시, RAM 한도가 엄격한 촘촘한 K8s 포드 |",
            "| **Rust** (`axum` + `deadpool-postgres`) | auth、cache_read、cache_mixed で先行。QR で先行。`mixed` と transfer に強い。micro 総合最速。サンプル中で最も低い idle RAM と最速のコールドスタート | 参入障壁が高い。開発は Go より遅い | ゲートウェイ、暗号、プロキシ、RAM 制限の厳しい密な K8s ポッド |",
            "| **Rust** (`axum` + `deadpool-postgres`) | Líder en auth, cache_read y cache_mixed. Líder en QR. Fuerte en `mixed` y transfer. Mejor tiempo total en micro. Menor RAM en reposo y arranque en frío más rápido de la muestra | Umbral de entrada alto. El desarrollo es más lento que en Go | Puertas de enlace, criptografía, proxies, pods K8s compactos con límites estrictos de RAM |",
        )
    )
    port.append(
        T(
            "| **Go** (`net/http` + `pgx`) | Лидер в `pipeline20`. Сильный `mixed` с ровным хвостом. Сильные stream и parse. Быстрый холодный старт | Regex RE2 работает без backtracking. GC удерживает арены после Argon2id | Универсальный бэкенд и микросервисы со смешанной I/O и CPU нагрузкой, CLI, потоковая обработка |",
            "| **Go** (`net/http` + `pgx`) | Leader on `pipeline20`. Strong `mixed` with an even tail. Strong stream and parse. Fast cold start | RE2 regex runs without backtracking. The GC retains arenas after Argon2id | Universal backend and microservices with mixed I/O and CPU load, CLI, streaming processing |",
            "| **Go** (`net/http` + `pgx`) | Πρωτοπόρος στο `pipeline20`. Ισχυρό `mixed` με ομοιόμορφη ουρά. Ισχυρά stream και parse. Γρήγορη ψυχρή εκκίνηση | Η regex RE2 εκτελείται χωρίς backtracking. Το GC διατηρεί αρένες μετά το Argon2id | Καθολικό backend και μικροϋπηρεσίες με μικτό φορτίο I/O και CPU, CLI, επεξεργασία ροής |",
            "| **Go**（`net/http` + `pgx`）| 在 `pipeline20` 中领先。`mixed` 强劲且尾延迟平稳。stream 和 parse 强劲。冷启动快 | RE2 正则不支持回溯。GC 在 Argon2id 后保留竞技场 | 混合 I/O 与 CPU 负载的通用后端和微服务、CLI、流式处理 |",
            "| **Go** (`net/http` + `pgx`) | `pipeline20` 선두. 균일한 꼬리를 지닌 강한 `mixed`. 강한 stream과 parse. 빠른 콜드 스타트 | RE2 정규식은 백트래킹 없음. GC가 Argon2id 후 아레나를 유지함 | 혼합 I/O와 CPU 부하를 쓰는 범용 백엔드와 마이크로서비스, CLI, 스트리밍 처리 |",
            "| **Go** (`net/http` + `pgx`) | `pipeline20` で先行。均一な末尾を持つ強い `mixed`。強い stream と parse。速いコールドスタート | RE2 正規表現はバックトラッキングなし。GC が Argon2id 後にアリーナを保持する | 混合 I/O+CPU 負荷の汎用バックエンドとマイクロサービス、CLI、ストリーミング処理 |",
            "| **Go** (`net/http` + `pgx`) | Líder en `pipeline20`. `mixed` fuerte con cola uniforme. Stream y parse fuertes. Arranque en frío rápido | La regex RE2 se ejecuta sin backtracking. El GC retiene arenas tras Argon2id | Backend universal y microservicios con carga mixta de I/O y CPU, CLI, procesamiento en streaming |",
        )
    )
    port.append(
        T(
            "| **Bun JIT** (`Bun.serve` + `Bun.sql`) | Лидер в db_read и в sweep на высокой конкурентности. Сильный media. Нативные модули закрывают json, gzip, password, formData и S3Client | Память в простое выше, чем у Rust и Go. Micro проходит медленнее, чем у Rust и Bun AOT. Под фоновой нагрузкой JIT показывает заметный разброс на hash | BFF и I/O-ориентированные API на TypeScript внутри той же JS-экосистемы |",
            "| **Bun JIT** (`Bun.serve` + `Bun.sql`) | Leader on db_read and on the high concurrency sweep. Strong media. Native modules cover json, gzip, password, formData and S3Client | Idle memory sits above Rust and Go. Micro runs slower than Rust and Bun AOT. JIT shows noticeable spread on hash under background load | BFF and I/O-oriented APIs on TypeScript inside the same JS ecosystem |",
            "| **Bun JIT** (`Bun.serve` + `Bun.sql`) | Πρωτοπόρος στο db_read και στο sweep υψηλής συγχρονικότητας. Ισχυρό media. Οι εγγενείς μονάδες καλύπτουν τα json, gzip, password, formData και S3Client | Η μνήμη idle βρίσκεται πάνω από τη Rust και την Go. Το Micro εκτελείται βραδύτερα από τη Rust και την Bun AOT. Η JIT παρουσιάζει αξιοσημείωτη διασπορά στο hash κάτω από φορτίο παρασκηνίου | BFF και API προσανατολισμένα στο I/O σε TypeScript μέσα στο ίδιο οικοσύστημα JS |",
            "| **Bun JIT**（`Bun.serve` + `Bun.sql`）| 在 db_read 和高并发 sweep 中领先。media 强劲。原生模块覆盖 json、gzip、password、formData 和 S3Client | 空闲内存高于 Rust 和 Go。micro 慢于 Rust 和 Bun AOT。在背景负载下 JIT 的 hash 波动明显 | 同一 JS 生态内面向 I/O 的 TypeScript BFF 和 API |",
            "| **Bun JIT** (`Bun.serve` + `Bun.sql`) | db_read와 높은 동시성 sweep 선두. 강한 media. 네이티브 모듈이 json, gzip, password, formData, S3Client를 커버함 | idle 메모리가 Rust와 Go보다 높음. micro가 Rust와 Bun AOT보다 느림. 백그라운드 부하에서 hash 변동이 눈에 띔 | 같은 JS 생태계 안에서 TypeScript로 만든 I/O 중심 BFF와 API |",
            "| **Bun JIT** (`Bun.serve` + `Bun.sql`) | db_read と高並行 sweep で先行。強い media。ネイティブモジュールが json、gzip、password、formData、S3Client をカバーする | idle メモリが Rust と Go より高い。micro は Rust と Bun AOT より遅い。バックグラウンド負荷下で hash のばらつきが目立つ | 同じ JS エコシステム内で TypeScript による I/O 中心の BFF と API |",
            "| **Bun JIT** (`Bun.serve` + `Bun.sql`) | Líder en db_read y en el barrido de alta concurrencia. Media fuerte. Los módulos nativos cubren json, gzip, password, formData y S3Client | La memoria en reposo supera a Rust y Go. Micro se ejecuta más lento que Rust y Bun AOT. JIT muestra una dispersión notable en hash bajo carga en segundo plano | BFF y API orientadas a I/O en TypeScript dentro del mismo ecosistema JS |",
        )
    )
    port.append(
        T(
            f"| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | Низкая idle RAM и быстрый холодный старт. Сильные upload и parse. Второе общее время в micro. Уступает JIT в сценариях: {', '.join(jit_leads)} | Скомпилированный бинарь крупный и требует `libstdc++`. Расход памяти в micro выше, чем у JIT | CLI, воркеры и edge-деплой, где важны холодный старт и idle RAM. Для остальных случаев JIT сохраняет смысл |",
            f"| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | Low idle RAM and fast cold start. Strong upload and parse. Second overall time in micro. Trails JIT on: {', '.join(jit_leads)} | The compiled binary stays large and requires `libstdc++`. Memory use in micro sits above JIT | CLI, workers and edge deployment where cold start and idle RAM matter. JIT keeps its place for other cases |",
            f"| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | Χαμηλή idle RAM και γρήγορη ψυχρή εκκίνηση. Ισχυρά upload και parse. Δεύτερος συνολικός χρόνος στο micro. Υστερεί της JIT στα εξής: {', '.join(jit_leads)} | Το μεταγλωττισμένο δυαδικό παραμένει μεγάλο και απαιτεί το `libstdc++`. Η χρήση μνήμης στο micro βρίσκεται πάνω από την JIT | CLI, εργαζόμενοι και ανάπτυξη edge όπου μετρά η ψυχρή εκκίνηση και η idle RAM. Η JIT διατηρεί τη θέση της για άλλες περιπτώσεις |",
            f"| **Bun AOT**（`bun compile --trim --no-compile-function-source --obfuscate`）| 空闲内存低且冷启动快。upload 和 parse 强劲。micro 总时间第二。在以下场景落后于 JIT：{', '.join(jit_leads)} | 编译后的二进制体积大且需要 `libstdc++`。micro 中的内存消耗高于 JIT | 冷启动与空闲内存重要的 CLI、worker 和边缘部署。其他情况仍适合 JIT |",
            f"| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | 낮은 idle RAM과 빠른 콜드 스타트. 강한 upload와 parse. micro 전체 시간 두 번째. JIT에 뒤지는 시나리오: {', '.join(jit_leads)} | 컴파일된 바이너리가 크고 `libstdc++`가 필요합니다. micro 메모리 사용량은 JIT보다 높습니다 | 콜드 스타트와 idle RAM이 중요한 CLI, 워커, 엣지 배포. 나머지 경우는 JIT가 제자리를 유지합니다 |",
            f"| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | 低い idle RAM と速いコールドスタート。強い upload と parse。micro 総合二位。JIT に後れを取るシナリオ: {', '.join(jit_leads)} | コンパイル済みバイナリが大きく `libstdc++` を必要とする。micro でのメモリ使用量は JIT より高い | コールドスタートと idle RAM が重要な CLI、ワーカー、エッジ展開。その他のケースでは JIT が引き続き適する |",
            f"| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | RAM en reposo baja y arranque en frío rápido. Upload y parse fuertes. Segundo tiempo total en micro. Va por detrás de JIT en: {', '.join(jit_leads)} | El binario compilado sigue siendo grande y requiere `libstdc++`. El uso de memoria en micro supera al de JIT | CLI, workers y despliegues edge donde importan el arranque en frío y la RAM en reposo. JIT mantiene su lugar para otros casos |",
        )
    )
    port.append(
        T(
            "| **Kotlin** (`Ktor` + `HikariCP` + корутины) | Ровный auth и cache_read. Средний QR. Redis, S3, multipart и JWT используют тот же стек, что и Java, с корутинами вместо потоков | Слабые db_read, parse, aggregate и `pipeline20`. После нагрузки JVM удерживает почти всю память | JVM-сервисы на Ktor в командах с Java-стеком, где корутины удобнее потоков |",
            "| **Kotlin** (`Ktor` + `HikariCP` + coroutines) | Even auth and cache_read. Mid-field QR. Redis, S3, multipart and JWT use the same stack as Java, with coroutines instead of threads | Weak db_read, parse, aggregate and `pipeline20`. The JVM retains nearly all memory after the load | JVM services on Ktor in teams with a Java stack, where coroutines suit the code better than threads |",
            "| **Kotlin** (`Ktor` + `HikariCP` + coroutines) | Ομοιόμορφο auth και cache_read. QR στο μεσαίο πεδίο. Τα Redis, S3, multipart και JWT χρησιμοποιούν την ίδια στοίβα με την Java, με coroutines αντί για νήματα | Ασθενή db_read, parse, aggregate και `pipeline20`. Το JVM διατηρεί σχεδόν όλη τη μνήμη μετά το φορτίο | Υπηρεσίες JVM σε Ktor σε ομάδες με στοίβα Java, όπου τα coroutines ταιριάζουν καλύτερα στον κώδικα από τα νήματα |",
            "| **Kotlin**（`Ktor` + `HikariCP` + 协程）| auth 和 cache_read 平稳。QR 为中游。Redis、S3、multipart 和 JWT 与 Java 使用相同技术栈，以协程代替线程 | db_read、parse、aggregate 和 `pipeline20` 较弱。负载后 JVM 几乎保留全部内存 | 有 Java 技术栈、协程比线程更合适的团队中的 Ktor JVM 服务 |",
            "| **Kotlin** (`Ktor` + `HikariCP` + 코루틴) | 균일한 auth와 cache_read. 중위권 QR. Redis, S3, multipart, JWT는 스레드 대신 코루틴으로 Java와 같은 스택 사용 | 약한 db_read, parse, aggregate, `pipeline20`. 부하 후 JVM이 거의 모든 메모리를 유지함 | 코루틴이 스레드보다 코드에 맞는 Java 스택 팀의 Ktor JVM 서비스 |",
            "| **Kotlin** (`Ktor` + `HikariCP` + コルーチン) | 均一な auth と cache_read。中位の QR。Redis、S3、multipart、JWT はスレッドではなくコルーチンで Java と同じスタックを使う | 弱い db_read、parse、aggregate、`pipeline20`。負荷後に JVM がほぼ全メモリを保持する | コルーチンがスレッドより合う Java スタックのチームにおける Ktor JVM サービス |",
            "| **Kotlin** (`Ktor` + `HikariCP` + coroutines) | Auth y cache_read uniformes. QR en la zona media. Redis, S3, multipart y JWT usan el mismo stack que Java, con corutinas en lugar de hilos | db_read, parse, aggregate y `pipeline20` débiles. La JVM retiene casi toda la memoria tras la carga | Servicios JVM en Ktor en equipos con un stack Java, donde las corutinas encajan mejor en el código que los hilos |",
        )
    )
    port.append(
        T(
            "| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | Второе место в cache_read. Ровные db_read и auth. `pipeline20` относится к верхней группе. Собственная реализация QR и PNG | Upload и QR относятся к нижней группе. Один процесс `Deno.serve` ограничивает параллелизм. Argon2id на WASM `hash-wasm` занимает нижнюю позицию и показывает высокий пик памяти | TS и JS сервисы на современном рантайме с Rust/Hyper HTTP внутри npm-экосистемы |",
            "| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | Second place on cache_read. Even db_read and auth. `pipeline20` belongs to the upper group. Own QR and PNG implementation | Upload and QR belong to the lower group. A single `Deno.serve` process limits parallelism. Argon2id on WASM `hash-wasm` sits at the bottom and shows a high peak memory | TS and JS services on a modern runtime with Rust/Hyper HTTP inside the npm ecosystem |",
            "| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | Δεύτερη θέση στο cache_read. Ομοιόμορφα db_read και auth. Το `pipeline20` ανήκει στην ανώτερη ομάδα. Δική της υλοποίηση QR και PNG | Το upload και το QR ανήκουν στη χαμηλότερη ομάδα. Μία διεργασία `Deno.serve` περιορίζει τον παραλληλισμό. Το Argon2id σε WASM `hash-wasm` βρίσκεται στο κάτω μέρος και παρουσιάζει υψηλή μέγιστη μνήμη | Υπηρεσίες TS και JS σε σύγχρονο χρόνο εκτέλεσης με HTTP Rust/Hyper μέσα στο οικοσύστημα npm |",
            "| **Deno 2**（`Deno.serve` + npm `postgres`/`redis`）| cache_read 第二名。db_read 和 auth 平稳。`pipeline20` 属于上层。自主实现 QR 和 PNG | Upload 和 QR 属于下层。单个 `Deno.serve` 进程限制并行度。WASM `hash-wasm` 的 Argon2id 排在最末且峰值内存高 | npm 生态内基于现代运行时与 Rust/Hyper HTTP 的 TS 和 JS 服务 |",
            "| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | cache_read 두 번째. 균일한 db_read와 auth. `pipeline20`은 상위 그룹. 자체 QR과 PNG 구현 | upload와 QR은 하위 그룹. 단일 `Deno.serve` 프로세스가 병렬성을 제한함. WASM `hash-wasm` Argon2id는 최하위이며 피크 메모리가 높음 | npm 생태계 안에서 Rust/Hyper HTTP를 쓰는 현대 런타임 기반 TS와 JS 서비스 |",
            "| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | cache_read 二位。均一な db_read と auth。`pipeline20` は上位グループ。独自の QR と PNG 実装 | upload と QR は下位グループ。単一の `Deno.serve` プロセスが並行性を制限する。WASM `hash-wasm` の Argon2id は最下位でピークメモリが高い | npm エコシステム内で Rust/Hyper HTTP を使う現代ランタイム上の TS と JS サービス |",
            "| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | Segundo lugar en cache_read. db_read y auth uniformes. `pipeline20` pertenece al grupo superior. Implementación propia de QR y PNG | Upload y QR pertenecen al grupo inferior. Un solo proceso `Deno.serve` limita el paralelismo. Argon2id en WASM `hash-wasm` ocupa el último lugar y muestra un pico de memoria alto | Servicios TS y JS en un runtime moderno con HTTP de Rust/Hyper dentro del ecosistema npm |",
        )
    )
    port.append(
        T(
            "| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | Сильные db_read и auth для BEAM. Лидер в Argon2id и bcrypt. Умеренная idle RAM | Upload через Plug.Parsers относится к нижней группе. Parse, QR и `pipeline20` относятся к нижней группе. Micro занимает одно из последних мест по времени и памяти | Сервисы на BEAM с конкурентным I/O. Тяжёлую CPU и JSON работу лучше выносить в NIF или порт |",
            "| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | Strong db_read and auth for a BEAM stack. Leader on Argon2id and bcrypt. Moderate idle RAM | Upload through Plug.Parsers belongs to the lower group. Parse, QR and `pipeline20` belong to the lower group. Micro sits near the bottom on time and memory | BEAM services with concurrent I/O. Heavy CPU and JSON work fits a NIF or a port better |",
            "| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | Ισχυρά db_read και auth για στοίβα BEAM. Πρωτοπόρος στο Argon2id και στο bcrypt. Μέτρια idle RAM | Το upload μέσω του Plug.Parsers ανήκει στη χαμηλότερη ομάδα. Το parse, το QR και το `pipeline20` ανήκουν στη χαμηλότερη ομάδα. Το Micro βρίσκεται κοντά στον πάτο ως προς χρόνο και μνήμη | Υπηρεσίες BEAM με ταυτόχρονο I/O. Η βαριά εργασία CPU και JSON ταιριάζει καλύτερα σε NIF ή θύρα |",
            "| **Elixir 1.19**（`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws）| 对 BEAM 技术栈而言 db_read 和 auth 强劲。在 Argon2id 和 bcrypt 中领先。空闲内存适中 | 经 Plug.Parsers 的 Upload 属于下层。Parse、QR 和 `pipeline20` 属于下层。Micro 时间和内存都接近末尾 | 并发 I/O 的 BEAM 服务。重型 CPU 和 JSON 工作更适合放到 NIF 或单独进程 |",
            "| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | BEAM 스택 기준으로 강한 db_read와 auth. Argon2id와 bcrypt 선두. 적당한 idle RAM | Plug.Parsers를 통한 upload는 하위 그룹. parse, QR, `pipeline20`은 하위 그룹. micro는 시간과 메모리 모두 하위권 | 동시 I/O를 쓰는 BEAM 서비스. 무거운 CPU와 JSON 작업은 NIF나 포트가 더 맞습니다 |",
            "| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | BEAM スタックとして強い db_read と auth。Argon2id と bcrypt で先行。適度な idle RAM | Plug.Parsers 経由の upload は下位グループ。parse、QR、`pipeline20` は下位グループ。micro は時間とメモリの両方で下位 | 並行 I/O の BEAM サービス。重い CPU と JSON 作業には NIF やポートが合う |",
            "| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | db_read y auth fuertes para un stack BEAM. Líder en Argon2id y bcrypt. RAM en reposo moderada | Upload mediante Plug.Parsers pertenece al grupo inferior. Parse, QR y `pipeline20` pertenecen al grupo inferior. Micro se sitúa cerca del final en tiempo y memoria | Servicios BEAM con I/O concurrente. El trabajo pesado de CPU y JSON encaja mejor en un NIF o un puerto |",
        )
    )
    port.append(
        T(
            "| **Node.js** (`node:http` + `postgres.js`) | Стабильный I/O и кэш с сильным cache_read. Ровный `pipeline20`. Зрелая экосистема npm | Idle RAM относится к верхней группе. Хвост на высокой конкурентности широкий. `mixed` относится к нижней группе. LRU в micro относится к самым медленным | Классические веб-сервисы и BFF, где поддержка npm и LTS важнее экономии памяти |",
            "| **Node.js** (`node:http` + `postgres.js`) | Stable I/O and cache with a strong cache_read. Even `pipeline20`. Mature npm ecosystem | Idle RAM belongs to the upper group. The tail widens at high concurrency. `mixed` belongs to the lower group. LRU in micro belongs to the slowest group | Classic web services and BFFs where npm and LTS support matters more than memory savings |",
            "| **Node.js** (`node:http` + `postgres.js`) | Σταθερό I/O και cache με ισχυρό cache_read. Ομοιόμορφο `pipeline20`. Ώριμο οικοσύστημα npm | Η idle RAM ανήκει στην ανώτερη ομάδα. Η ουρά πλαταίνει σε υψηλή συγχρονικότητα. Το `mixed` ανήκει στη χαμηλότερη ομάδα. Το LRU στο micro ανήκει στη βραδύτερη ομάδα | Κλασικές υπηρεσίες web και BFF όπου η υποστήριξη npm και LTS μετρά περισσότερο από την εξοικονόμηση μνήμης |",
            "| **Node.js**（`node:http` + `postgres.js`）| I/O 和缓存稳定，cache_read 强劲。`pipeline20` 平稳。npm 生态成熟 | 空闲内存属于上层。高并发时尾延迟变宽。`mixed` 属于下层。micro 中的 LRU 属于最慢一档 | npm 支持与 LTS 比节省内存更重要的经典 Web 服务和 BFF |",
            "| **Node.js** (`node:http` + `postgres.js`) | 강한 cache_read를 지닌 안정적인 I/O와 캐시. 균일한 `pipeline20`. 성숙한 npm 생태계 | idle RAM은 상위 그룹. 높은 동시성에서 꼬리가 넓어짐. `mixed`는 하위 그룹. micro의 LRU는 가장 느린 그룹 | 메모리 절약보다 npm과 LTS 지원이 중요한 고전 웹 서비스와 BFF |",
            "| **Node.js** (`node:http` + `postgres.js`) | 強い cache_read を持つ安定した I/O とキャッシュ。均一な `pipeline20`。成熟した npm エコシステム | idle RAM は上位グループ。高並行で末尾が広がる。`mixed` は下位グループ。micro の LRU は最も遅いグループ | メモリ節約より npm と LTS サポートが重要な古典的な Web サービスと BFF |",
            "| **Node.js** (`node:http` + `postgres.js`) | I/O y caché estables con un cache_read fuerte. `pipeline20` uniforme. Ecosistema npm maduro | La RAM en reposo pertenece al grupo superior. La cola se ensancha con alta concurrencia. `mixed` pertenece al grupo inferior. LRU en micro pertenece al grupo más lento | Servicios web clásicos y BFF donde el soporte de npm y LTS importa más que el ahorro de memoria |",
        )
    )
    port.append(
        T(
            "| **PHP 8.4** (FrankenPHP worker) | Worker mode с PDO показывает конкурентоспособный transfer. `pipeline20` относится к средней группе с ровным хвостом | Запись в БД относится к нижней группе. Aggregate замыкает группу. Idle RAM самая высокая в выборке, холодный старт медленный | Существующие веб-приложения и API с транзакционной логикой. Переход на FrankenPHP здесь обходится без переписывания |",
            "| **PHP 8.4** (FrankenPHP worker) | Worker mode with PDO shows a competitive transfer. `pipeline20` belongs to the middle group with an even tail | Database writes belong to the lower group. Aggregate closes the group. Idle RAM reaches the highest level in the sample, and cold start runs slow | Existing web applications and APIs with transactional logic. Migration to FrankenPHP avoids a rewrite here |",
            "| **PHP 8.4** (FrankenPHP worker) | Η λειτουργία worker με PDO παρουσιάζει ανταγωνιστικό transfer. Το `pipeline20` ανήκει στη μεσαία ομάδα με ομοιόμορφη ουρά | Οι εγγραφές στη βάση δεδομένων ανήκουν στη χαμηλότερη ομάδα. Το aggregate κλείνει την ομάδα. Η idle RAM φτάνει το υψηλότερο επίπεδο στο δείγμα και η ψυχρή εκκίνηση είναι αργή | Υπάρχουσες εφαρμογές web και API με λογική συναλλαγών. Η μετάβαση στο FrankenPHP αποφεύγει εδώ την επαναγραφή |",
            "| **PHP 8.4**（FrankenPHP worker）| 带 PDO 的 worker 模式 transfer 具有竞争力。`pipeline20` 属于中层且尾延迟平稳 | 数据库写入属于下层。Aggregate 排在末尾。空闲内存为样本最高，冷启动慢 | 带事务逻辑的现有 Web 应用和 API。此处迁移到 FrankenPHP 无需重写 |",
            "| **PHP 8.4** (FrankenPHP worker) | PDO를 쓰는 worker 모드가 경쟁력 있는 transfer를 보임. `pipeline20`은 균일한 꼬리로 중위 그룹 | DB 쓰기는 하위 그룹. aggregate가 그룹을 마침. idle RAM은 표본 최고이며 콜드 스타트는 느림 | 트랜잭션 로직을 지닌 기존 웹 앱과 API. FrankenPHP로의 이전은 여기서 재작성을 피합니다 |",
            "| **PHP 8.4** (FrankenPHP worker) | PDO を使う worker モードは競争力のある transfer を示す。`pipeline20` は均一な末尾で中位グループ | DB 書き込みは下位グループ。aggregate がグループを締める。idle RAM はサンプル最高でコールドスタートは遅い | トランザクションロジックを持つ既存の Web アプリと API。FrankenPHP への移行はここでは書き直しを避ける |",
            "| **PHP 8.4** (FrankenPHP worker) | El modo worker con PDO muestra un transfer competitivo. `pipeline20` pertenece al grupo medio con una cola uniforme | Las escrituras en base de datos pertenecen al grupo inferior. Aggregate cierra el grupo. La RAM en reposo alcanza el nivel más alto de la muestra, y el arranque en frío es lento | Aplicaciones web y API existentes con lógica transaccional. Migrar a FrankenPHP evita aquí una reescritura |",
        )
    )
    port.append(
        T(
            "| **Python** (`aiohttp` + `asyncpg`) | Сильный aggregate для интерпретируемого стека. Argon2id относится к верхней середине группы. SHA-256 в micro относится к быстрым | Idle и пик памяти относятся к верхней группе. Холодный старт медленный. Micro замыкает список по времени. Хвост в sweep самый широкий в выборке | AI и ML обвязки, оркестрация API, сервисы с тяжёлой работой в библиотеках C и Rust |",
            "| **Python** (`aiohttp` + `asyncpg`) | Strong aggregate for an interpreted stack. Argon2id belongs to the upper middle of the group. SHA-256 in micro belongs to the fast group | Idle and peak memory belong to the upper group. Cold start runs slow. Micro closes the time list. The sweep tail reaches the widest level in the sample | AI and ML glue, API orchestration, services with heavy work in C and Rust libraries |",
            "| **Python** (`aiohttp` + `asyncpg`) | Ισχυρό aggregate για ερμηνευόμενη στοίβα. Το Argon2id ανήκει στο ανώτερο μέσο της ομάδας. Το SHA-256 στο micro ανήκει στην ομάδα ταχείας εκτέλεσης | Η μνήμη idle και μέγιστη ανήκουν στην ανώτερη ομάδα. Η ψυχρή εκκίνηση είναι αργή. Το Micro κλείνει τη λίστα χρόνου. Η ουρά στο sweep φτάνει το πλατύτερο επίπεδο στο δείγμα | Κόλλα AI και ML, ενορχήστρωση API, υπηρεσίες με βαριά εργασία σε βιβλιοθήκες C και Rust |",
            "| **Python**（`aiohttp` + `asyncpg`）| 对解释型技术栈而言 aggregate 强劲。Argon2id 属于集团上中层。micro 中的 SHA-256 属于快速一档 | 空闲内存和峰值内存属于上层。冷启动慢。Micro 时间垫底。sweep 尾延迟为样本最宽 | AI 与 ML 胶水代码、API 编排、重型工作放在 C 和 Rust 库中的服务 |",
            "| **Python** (`aiohttp` + `asyncpg`) | 해석 스택 기준으로 강한 aggregate. Argon2id는 그룹 상위 중간. micro의 SHA-256은 빠른 그룹 | idle과 피크 메모리는 상위 그룹. 콜드 스타트는 느림. micro 시간 목록을 마침. sweep 꼬리는 표본 중 가장 넓음 | AI와 ML 접착 코드, API 오케스트레이션, 무거운 작업을 C와 Rust 라이브러리에 둔 서비스 |",
            "| **Python** (`aiohttp` + `asyncpg`) | インタプリタスタックとして強い aggregate。Argon2id はグループの上中位。micro の SHA-256 は速いグループ | idle とピークメモリは上位グループ。コールドスタートは遅い。micro 時間リストを締める。sweep の末尾はサンプルで最も広い | AI と ML の接着コード、API オーケストレーション、重い作業を C と Rust ライブラリに置くサービス |",
            "| **Python** (`aiohttp` + `asyncpg`) | Aggregate fuerte para una pila interpretada. Argon2id pertenece a la parte superior media del grupo. SHA-256 en micro pertenece al grupo rápido | La memoria en reposo y el pico pertenecen al grupo superior. El arranque en frío es lento. Micro cierra la lista de tiempos. La cola en el barrido alcanza el nivel más ancho de la muestra | Pegamento de AI y ML, orquestación de API, servicios con trabajo pesado en bibliotecas de C y Rust |",
        )
    )
    port.append(
        T(
            "| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | Второе место в QR. Сильные auth и cache_read. `pipeline20` идёт следом за Go. Низкая деградация хвоста в `mixed`. Micro относится к быстрым | db_read относится к нижней середине группы. Пик памяти относится к верхней группе. Холодный старт медленнее, чем у Go и Rust | Корпоративный бэкенд на Windows, Azure и Kubernetes в командах с готовым .NET стеком |",
            "| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | Second place on QR. Strong auth and cache_read. `pipeline20` follows Go. Low tail degradation on `mixed`. Micro belongs to the fast group | db_read belongs to the lower middle of the group. Peak memory belongs to the upper group. Cold start runs slower than Go and Rust | Enterprise backend on Windows, Azure and Kubernetes in teams with a ready .NET stack |",
            "| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | Δεύτερη θέση στο QR. Ισχυρά auth και cache_read. Το `pipeline20` ακολουθεί την Go. Χαμηλή υποβάθμιση ουράς στο `mixed`. Το Micro ανήκει στην ομάδα ταχείας εκτέλεσης | Το db_read ανήκει στο κατώτερο μέσο της ομάδας. Η μέγιστη μνήμη ανήκει στην ανώτερη ομάδα. Η ψυχρή εκκίνηση είναι βραδύτερη από την Go και τη Rust | Εταιρικό backend σε Windows, Azure και Kubernetes σε ομάδες με έτοιμη στοίβα .NET |",
            "| **C# / .NET 10**（`ASP.NET Core` + `Npgsql`）| QR 第二名。auth 和 cache_read 强劲。`pipeline20` 紧随 Go。`mixed` 尾延迟退化低。Micro 属于快速一档 | db_read 属于集团下中层。峰值内存属于上层。冷启动慢于 Go 和 Rust | 有现成 .NET 技术栈的团队在 Windows、Azure 和 Kubernetes 上的企业后端 |",
            "| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | QR 두 번째. 강한 auth와 cache_read. `pipeline20`은 Go를 뒤따름. `mixed` 꼬리 저하 낮음. micro는 빠른 그룹 | db_read는 그룹 하위 중간. 피크 메모리는 상위 그룹. 콜드 스타트는 Go와 Rust보다 느림 | 준비된 .NET 스택을 지닌 팀의 Windows, Azure, Kubernetes 기업 백엔드 |",
            "| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | QR 二位。強い auth と cache_read。`pipeline20` は Go に続く。`mixed` の末尾劣化が低い。micro は速いグループ | db_read はグループの下中位。ピークメモリは上位グループ。コールドスタートは Go と Rust より遅い | 用意された .NET スタックを持つチームの Windows、Azure、Kubernetes でのエンタープライズバックエンド |",
            "| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | Segundo lugar en QR. Auth y cache_read fuertes. `pipeline20` sigue a Go. Degradación de cola baja en `mixed`. Micro pertenece al grupo rápido | db_read pertenece a la parte inferior media del grupo. El pico de memoria pertenece al grupo superior. El arranque en frío es más lento que en Go y Rust | Backend empresarial en Windows, Azure y Kubernetes en equipos con un stack .NET listo |",
        )
    )
    port.append(
        T(
            "| **Java 25** (`HttpServer` + virtual threads) | Сильный `mixed` и ровный auth. Сильный db_read. Высокая конкурентность в sweep относится к верхней группе | Idle RAM, пик памяти и холодный старт относятся к верхней или медленной группе выборки. `pipeline20` относится к нижней группе. CPU время в micro высокое | Корпоративные JVM-сервисы. Виртуальные потоки выравнивают смешанный и конкурентный I/O ценой памяти JVM |",
            "| **Java 25** (`HttpServer` + virtual threads) | Strong `mixed` with even auth. Strong db_read. High concurrency sweep performance belongs to the upper group | Idle RAM, peak memory and cold start belong to the upper or slower group of the sample. `pipeline20` belongs to the lower group. CPU time in micro runs high | Enterprise JVM services. Virtual threads even out mixed and concurrent I/O at the cost of JVM memory |",
            "| **Java 25** (`HttpServer` + virtual threads) | Ισχυρό `mixed` με ομοιόμορφο auth. Ισχυρό db_read. Η απόδοση sweep υψηλής συγχρονικότητας ανήκει στην ανώτερη ομάδα | Η idle RAM, η μέγιστη μνήμη και η ψυχρή εκκίνηση ανήκουν στην ανώτερη ή βραδύτερη ομάδα του δείγματος. Το `pipeline20` ανήκει στη χαμηλότερη ομάδα. Ο χρόνος CPU στο micro είναι υψηλός | Εταιρικές υπηρεσίες JVM. Τα εικονικά νήματα εξομαλύνουν το μικτό και ταυτόχρονο I/O με κόστος τη μνήμη JVM |",
            "| **Java 25**（`HttpServer` + 虚拟线程）| `mixed` 强劲且 auth 平稳。db_read 强劲。高并发 sweep 表现属于上层 | 空闲内存、峰值内存和冷启动属于上层或较慢一档。`pipeline20` 属于下层。micro 中 CPU 时间较高 | 企业 JVM 服务。虚拟线程以 JVM 内存为代价抹平混合与并发 I/O |",
            "| **Java 25** (`HttpServer` + virtual threads) | 균일한 auth를 지닌 강한 `mixed`. 강한 db_read. 높은 동시성 sweep 성능은 상위 그룹 | idle RAM, 피크 메모리, 콜드 스타트는 표본의 상위 또는 느린 그룹. `pipeline20`은 하위 그룹. micro CPU 시간 높음 | 기업용 JVM 서비스. 가상 스레드가 JVM 메모리 비용으로 혼합 및 동시 I/O를 평탄화합니다 |",
            "| **Java 25** (`HttpServer` + 仮想スレッド) | 均一な auth を持つ強い `mixed`。強い db_read。高並行 sweep の性能は上位グループ | idle RAM、ピークメモリ、コールドスタートはサンプルの上位または遅いグループ。`pipeline20` は下位グループ。micro の CPU 時間が高い | エンタープライズ JVM サービス。仮想スレッドは JVM メモリを代償に混合・並行 I/O を平滑化する |",
            "| **Java 25** (`HttpServer` + virtual threads) | `mixed` fuerte con auth uniforme. db_read fuerte. El rendimiento del barrido de alta concurrencia pertenece al grupo superior | La RAM en reposo, el pico de memoria y el arranque en frío pertenecen al grupo superior o más lento de la muestra. `pipeline20` pertenece al grupo inferior. El tiempo de CPU en micro es alto | Servicios JVM empresariales. Los hilos virtuales igualan el I/O mixto y concurrente a costa de la memoria JVM |",
        )
    )
    port.append(
        T(
            "| **C++** (`Drogon` + `libpq` + `hiredis`) | Сильные db_read, auth и db_write. В QR стек занимает второе место. Сильный `mixed` с низкой деградацией хвоста. Micro относится к самым быстрым. Низкая idle RAM | Drogon, async ORM, Redis, HttpClient и libpq pipeline требуют ручной работы. Multipart и S3 SigV4 реализуются вручную. CPU и CLI сценарии слабее, чем I/O сценарии | Системные шлюзы, прокси и высоконагруженные сервисы, где C++ допустим по процессу |",
            "| **C++** (`Drogon` + `libpq` + `hiredis`) | Strong db_read, auth and db_write. Second place on QR. Strong `mixed` with low tail degradation. Micro belongs to the fastest group. Low idle RAM | Drogon, async ORM, Redis, HttpClient and the libpq pipeline require manual work. Multipart and S3 SigV4 stay hand written. CPU and CLI scenarios run weaker than I/O scenarios | System gateways, proxies and high-load services where C++ fits the process |",
            "| **C++** (`Drogon` + `libpq` + `hiredis`) | Ισχυρά db_read, auth και db_write. Δεύτερη θέση στο QR. Ισχυρό `mixed` με χαμηλή υποβάθμιση ουράς. Το Micro ανήκει στην ταχύτερη ομάδα. Χαμηλή idle RAM | Τα Drogon, async ORM, Redis, HttpClient και η libpq pipeline απαιτούν χειρωνακτική εργασία. Το Multipart και το S3 SigV4 παραμένουν χειρογράφητα. Τα σενάρια CPU και CLI εκτελούνται ασθενέστερα από τα σενάρια I/O | Πύλες συστήματος, διαμεσολαβητές και υπηρεσίες υψηλού φορτίου όπου η C++ ταιριάζει στη διεργασία |",
            "| **C++**（`Drogon` + `libpq` + `hiredis`）| db_read、auth 和 db_write 强劲。QR 第二名。`mixed` 强劲且尾延迟退化低。Micro 属于最快一档。空闲内存低 | Drogon、异步 ORM、Redis、HttpClient 和 libpq pipeline 都需要手工处理。Multipart 和 S3 SigV4 仍为手写。CPU 与 CLI 场景弱于 I/O 场景 | 流程允许 C++ 的系统网关、代理和高负载服务 |",
            "| **C++** (`Drogon` + `libpq` + `hiredis`) | 강한 db_read, auth, db_write. QR 두 번째. 꼬리 저하가 낮은 강한 `mixed`. micro는 가장 빠른 그룹. 낮은 idle RAM | Drogon, 비동기 ORM, Redis, HttpClient, libpq pipeline은 수작업 필요. multipart와 S3 SigV4는 손으로 작성됨. CPU와 CLI 시나리오는 I/O 시나리오보다 약함 | C++가 프로세스에 맞는 시스템 게이트웨이, 프록시, 고부하 서비스 |",
            "| **C++** (`Drogon` + `libpq` + `hiredis`) | 強い db_read、auth、db_write。QR 二位。末尾劣化の低い強い `mixed`。micro は最速グループ。低い idle RAM | Drogon、非同期 ORM、Redis、HttpClient、libpq pipeline は手作業が必要。multipart と S3 SigV4 は手書きのまま。CPU と CLI シナリオは I/O シナリオより弱い | C++ がプロセスに合うシステムゲートウェイ、プロキシ、高負荷サービス |",
            "| **C++** (`Drogon` + `libpq` + `hiredis`) | db_read, auth y db_write fuertes. Segundo lugar en QR. `mixed` fuerte con degradación de cola baja. Micro pertenece al grupo más rápido. RAM en reposo baja | Drogon, ORM asíncrono, Redis, HttpClient y el pipeline de libpq requieren trabajo manual. Multipart y S3 SigV4 siguen escritos a mano. Los escenarios de CPU y CLI rinden menos que los de I/O | Puertas de enlace de sistema, proxies y servicios de alta carga donde C++ encaja en el proceso |",
        )
    )
    portraits = "\n".join(port) + "\n\n"

    # Practical
    prac = [
        T(
            "## Практическое правило выбора",
            "## Practical selection rule",
            "## Πρακτικός κανόνας επιλογής",
            "## 实用选型规则",
            "## 실무 선택 규칙",
            "## 実務上の選択ルール",
            "## Regla práctica de selección",
        ),
        "",
    ]
    prac.append(
        T(
            "- Плотные поды и низкий облачный счёт требуют Rust. Стек лидирует в QR, `mixed` и cache_read. Idle RAM у Rust самая низкая в выборке. Точные значения лежат в таблицах отчёта.",
            "- Dense pods and a low cloud bill point to Rust. This stack leads QR, `mixed` and cache_read. Rust shows the lowest idle RAM in the sample. Exact values live in the report tables.",
            "- Τα πυκνά pods και ένας χαμηλός λογαριασμός cloud δείχνουν προς τη Rust. Αυτή η στοίβα προηγείται στο QR, στο `mixed` και στο cache_read. Η Rust παρουσιάζει τη χαμηλότερη idle RAM στο δείγμα. Οι ακριβείς τιμές βρίσκονται στους πίνακες της αναφοράς.",
            "- 紧凑的 Pod 和低廉的云账单需要 Rust。该技术栈在 QR、`mixed` 和 cache_read 中领先。Rust 的空闲内存为样本最低。确切数值见报告表格。",
            "- 촘촘한 포드와 낮은 클라우드 비용은 Rust를 가리킵니다. 이 스택은 QR, `mixed`, cache_read를 이끕니다. Rust는 표본 중 가장 낮은 idle RAM을 보입니다. 정확한 값은 리포트 표에 있습니다.",
            "- 密なポッドと低いクラウドコストは Rust を指します。このスタックは QR、`mixed`、cache_read をリードします。Rust はサンプル中で最も低い idle RAM を示します。正確な値はレポート表にあります。",
            "- Los pods compactos y una factura de nube baja apuntan a Rust. Esta pila lidera QR, `mixed` y cache_read. Rust muestra la menor RAM en reposo de la muestra. Los valores exactos están en las tablas del informe.",
        )
    )
    prac.append(
        T(
            "- Универсальный бэкенд со смешанной нагрузкой держит Go. Стек лидирует в `pipeline20`. Stream и parse у Go относятся к сильным сценариям.",
            "- Go holds a mixed load in a universal backend role. This stack leads `pipeline20`. Stream and parse belong to the strong scenarios for Go.",
            "- Η Go κρατά ένα μικτό φορτίο σε ρόλο καθολικού backend. Αυτή η στοίβα προηγείται στο `pipeline20`. Το stream και το parse ανήκουν στα ισχυρά σενάρια για την Go.",
            "- Go 能以通用后端角色承载混合负载。该技术栈在 `pipeline20` 中领先。stream 和 parse 是 Go 的强项场景。",
            "- Go는 범용 백엔드 역할로 혼합 부하를 지탱합니다. 이 스택은 `pipeline20`을 이끕니다. stream과 parse는 Go의 강한 시나리오에 속합니다.",
            "- Go は汎用バックエンドの役割で混合負荷を支えます。このスタックは `pipeline20` をリードします。stream と parse は Go の強いシナリオに属します。",
            "- Go sostiene una carga mixta en un rol de backend universal. Esta pila lidera `pipeline20`. Stream y parse pertenecen a los escenarios fuertes de Go.",
        )
    )
    prac.append(
        T(
            "- TypeScript-команда с I/O нагрузкой смотрит на Bun. JIT лидирует в db_read и в sweep на высокой конкурентности. AOT лидирует в upload и показывает низкую idle RAM. В transfer AOT опережает JIT.",
            "- A TypeScript team running I/O load looks at Bun. JIT leads db_read and the high concurrency sweep. AOT leads upload and shows low idle RAM. AOT passes JIT on transfer.",
            "- Μια ομάδα TypeScript με φορτίο I/O κοιτάζει την Bun. Η JIT προηγείται στο db_read και στο sweep υψηλής συγχρονικότητας. Η AOT προηγείται στο upload και παρουσιάζει χαμηλή idle RAM. Η AOT προσπερνά την JIT στο transfer.",
            "- 承担 I/O 负载的 TypeScript 团队应看 Bun。JIT 在 db_read 和高并发 sweep 中领先。AOT 在 upload 中领先且空闲内存低。在 transfer 中 AOT 超过 JIT。",
            "- I/O 부하를 하는 TypeScript 팀은 Bun을 봅니다. JIT는 db_read와 높은 동시성 sweep을 이끕니다. AOT는 upload를 이끌고 낮은 idle RAM을 보입니다. transfer에서는 AOT가 JIT를 앞섭니다.",
            "- I/O 負荷を担う TypeScript チームは Bun を見ます。JIT は db_read と高並行 sweep をリードします。AOT は upload をリードし低い idle RAM を示します。transfer では AOT が JIT を上回ります。",
            "- Un equipo TypeScript con carga de I/O mira hacia Bun. JIT lidera db_read y el barrido de alta concurrencia. AOT lidera upload y muestra una RAM en reposo baja. AOT supera a JIT en transfer.",
        )
    )
    prac.append(
        T(
            "- Существующий проект на Python или PHP не требует переписывания ради CRUD. Python выигрывает от выноса тяжёлой работы в нативные модули C и Rust. PHP выигрывает от перевода на FrankenPHP в worker mode.",
            "- An existing Python or PHP project needs no rewrite for CRUD work. Python gains from moving heavy work into native C and Rust modules. PHP gains from a move to FrankenPHP worker mode.",
            "- Ένα υπάρχον έργο Python ή PHP δεν χρειάζεται επαναγραφή για εργασία CRUD. Η Python κερδίζει από τη μετακίνηση βαριάς εργασίας σε εγγενείς μονάδες C και Rust. Η PHP κερδίζει από μετάβαση στη λειτουργία worker του FrankenPHP.",
            "- 现有的 Python 或 PHP 项目无需为 CRUD 工作重写。Python 可从把重型工作移到 C 和 Rust 原生模块中获益。PHP 可从迁移到 FrankenPHP worker 模式中获益。",
            "- 기존 Python이나 PHP 프로젝트는 CRUD 작업에 재작성이 필요 없습니다. Python은 무거운 작업을 네이티브 C와 Rust 모듈로 옮기면 이득을 봅니다. PHP는 FrankenPHP worker 모드로 옮기면 이득을 봅니다.",
            "- 既存の Python や PHP プロジェクトは CRUD 作業のために書き直す必要はありません。Python は重い作業をネイティブ C と Rust モジュールへ移すことで利を得ます。PHP は FrankenPHP worker モードへの移行で利を得ます。",
            "- Un proyecto Python o PHP existente no necesita reescritura para trabajo CRUD. Python gana al mover el trabajo pesado a módulos nativos de C y Rust. PHP gana al pasar al modo worker de FrankenPHP.",
        )
    )
    prac.append(
        T(
            "- Корпоративная команда с инфраструктурой .NET выбирает C#. Стек занимает второе место в QR после Rust. Auth и cache_read у C# относятся к лидирующей группе.",
            "- An enterprise team with .NET infrastructure chooses C#. This stack holds second place on QR behind Rust. Auth and cache_read belong to the leading group for C#.",
            "- Μια εταιρική ομάδα με υποδομή .NET επιλέγει C#. Αυτή η στοίβα κατέχει τη δεύτερη θέση στο QR πίσω από τη Rust. Το auth και το cache_read ανήκουν στην ομάδα πρωτοπορίας για την C#.",
            "- 有 .NET 基础设施的企业团队选择 C#。该技术栈在 QR 中位居 Rust 之后的第二名。C# 的 auth 和 cache_read 属于领先集团。",
            "- .NET 인프라를 지닌 기업 팀은 C#를 선택합니다. 이 스택은 Rust에 이어 QR에서 두 번째를 유지합니다. auth와 cache_read는 C#의 선두 그룹에 속합니다.",
            "- .NET インフラを持つエンタープライズチームは C# を選びます。このスタックは Rust に次いで QR で二位を保ちます。auth と cache_read は C# の先頭グループに属します。",
            "- Un equipo empresarial con infraestructura .NET elige C#. Esta pila mantiene el segundo lugar en QR tras Rust. Auth y cache_read pertenecen al grupo líder de C#.",
        )
    )
    prac.append(
        T(
            "- Компания с JVM инфраструктурой выбирает Java при важности смешанного и конкурентного I/O. Виртуальные потоки выравнивают `mixed` нагрузку. Платой служит память JVM.",
            "- A company with JVM infrastructure picks Java when mixed and concurrent I/O matter. Virtual threads even out the `mixed` load. JVM memory forms the price for that behaviour.",
            "- Μια εταιρεία με υποδομή JVM επιλέγει Java όταν μετρά το μικτό και ταυτόχρονο I/O. Τα εικονικά νήματα εξομαλύνουν το φορτίο `mixed`. Η μνήμη JVM αποτελεί το τίμημα για αυτή τη συμπεριφορά.",
            "- 当混合与并发 I/O 重要时，有 JVM 基础设施的公司应选择 Java。虚拟线程抹平 `mixed` 负载。为此付出的代价是 JVM 内存。",
            "- JVM 인프라를 지닌 회사는 혼합 및 동시 I/O가 중요할 때 Java를 고릅니다. 가상 스레드는 `mixed` 부하를 평탄화합니다. 대가는 JVM 메모리입니다.",
            "- JVM インフラを持つ企業は、混合・並行 I/O が重要なときに Java を選びます。仮想スレッドは `mixed` 負荷を平滑化します。その代償は JVM メモリです。",
            "- Una empresa con infraestructura JVM elige Java cuando importan el I/O mixto y concurrente. Los hilos virtuales igualan la carga `mixed`. La memoria JVM forma el precio de ese comportamiento.",
        )
    )
    prac.append(
        T(
            "- TypeScript-рантайм с `Deno.serve` на Rust/Hyper подходит командам внутри npm-экосистемы. Cache_read у Deno относится к сильным сценариям. Upload, QR и Argon2id относятся к медленной группе.",
            "- A TypeScript runtime with `Deno.serve` on Rust/Hyper suits teams inside the npm ecosystem. Cache_read belongs to the strong scenarios for Deno. Upload, QR and Argon2id belong to the slow group.",
            "- Ένας χρόνος εκτέλεσης TypeScript με `Deno.serve` σε Rust/Hyper ταιριάζει σε ομάδες μέσα στο οικοσύστημα npm. Το cache_read ανήκει στα ισχυρά σενάρια για την Deno. Το upload, το QR και το Argon2id ανήκουν στη βραδύτερη ομάδα.",
            "- 基于 Rust/Hyper 的 `Deno.serve` TypeScript 运行时适合 npm 生态内的团队。cache_read 是 Deno 的强项场景。Upload、QR 和 Argon2id 属于较慢一档。",
            "- Rust/Hyper 기반 `Deno.serve` TypeScript 런타임은 npm 생태계 안의 팀에 맞습니다. cache_read는 Deno의 강한 시나리오에 속합니다. upload, QR, Argon2id는 느린 그룹에 속합니다.",
            "- Rust/Hyper 上の `Deno.serve` TypeScript ランタイムは npm エコシステム内のチームに合います。cache_read は Deno の強いシナリオに属します。upload、QR、Argon2id は遅いグループに属します。",
            "- Un runtime TypeScript con `Deno.serve` en Rust/Hyper encaja en equipos dentro del ecosistema npm. Cache_read pertenece a los escenarios fuertes de Deno. Upload, QR y Argon2id pertenecen al grupo lento.",
        )
    )
    prac.append(
        T(
            "- BEAM стек на Bandit, Plug, Postgrex, Redix, Joken и Req подходит сервисам с конкурентным I/O. Elixir лидирует в Argon2id. Upload, parse и QR относятся к нижней группе.",
            "- A BEAM stack on Bandit, Plug, Postgrex, Redix, Joken and Req suits services with concurrent I/O. Elixir leads Argon2id. Upload, parse and QR belong to the lower group.",
            "- Μια στοίβα BEAM σε Bandit, Plug, Postgrex, Redix, Joken και Req ταιριάζει σε υπηρεσίες με ταυτόχρονο I/O. Η Elixir προηγείται στο Argon2id. Το upload, το parse και το QR ανήκουν στη χαμηλότερη ομάδα.",
            "- 基于 Bandit、Plug、Postgrex、Redix、Joken 和 Req 的 BEAM 技术栈适合并发 I/O 服务。Elixir 在 Argon2id 中领先。Upload、parse 和 QR 属于下层。",
            "- Bandit, Plug, Postgrex, Redix, Joken, Req 기반 BEAM 스택은 동시 I/O 서비스에 맞습니다. Elixir는 Argon2id를 이끕니다. upload, parse, QR은 하위 그룹에 속합니다.",
            "- Bandit、Plug、Postgrex、Redix、Joken、Req 上の BEAM スタックは並行 I/O サービスに合います。Elixir は Argon2id をリードします。upload、parse、QR は下位グループに属します。",
            "- Una pila BEAM en Bandit, Plug, Postgrex, Redix, Joken y Req encaja en servicios con I/O concurrente. Elixir lidera Argon2id. Upload, parse y QR pertenecen al grupo inferior.",
        )
    )
    prac.append(
        T(
            "- Верхняя граница по CPU и памяти достигается на C++ с Drogon. Стек силён в db_read и auth. Платой служит ручная работа с памятью, драйверами и сборкой.",
            "- The upper bound on CPU and memory comes from C++ with Drogon. This stack runs strong on db_read and auth. Manual memory, driver and build work forms the price.",
            "- Το ανώτατο όριο σε CPU και μνήμη προέρχεται από την C++ με Drogon. Αυτή η στοίβα εκτελείται ισχυρά στο db_read και στο auth. Η χειρωνακτική εργασία μνήμης, οδηγών και κατασκευής αποτελεί το τίμημα.",
            "- CPU 与内存的上界来自 Drogon 加持的 C++。该技术栈在 db_read 和 auth 中表现强劲。付出的代价是手工处理内存、驱动和构建。",
            "- CPU와 메모리의 상한은 Drogon을 쓰는 C++가 제시합니다. 이 스택은 db_read와 auth에서 강합니다. 수작업 메모리, 드라이버, 빌드 작업이 대가입니다.",
            "- CPU とメモリの上限は Drogon を使う C++ が示します。このスタックは db_read と auth で強く出ます。手作業のメモリ、ドライバ、ビルド作業が代償です。",
            "- El límite superior de CPU y memoria proviene de C++ con Drogon. Esta pila rinde fuerte en db_read y auth. El trabajo manual de memoria, controladores y compilación forma el precio.",
        )
    )
    prac.append(
        T(
            "- Node.js выбирают, когда зрелость экосистемы и LTS важнее расхода памяти и широких хвостов на высокой конкурентности.",
            "- Teams pick Node.js when ecosystem maturity and LTS support outweigh memory use and wide tails at high concurrency.",
            "- Οι ομάδες επιλέγουν το Node.js όταν η ωριμότητα του οικοσυστήματος και η υποστήριξη LTS υπερτερούν της χρήσης μνήμης και των πλατιών ουρών σε υψηλή συγχρονικότητα.",
            "- 当生态成熟度和 LTS 支持比内存消耗以及高并发下较宽的尾延迟更重要时，团队应选择 Node.js。",
            "- 생태계 성숙도와 LTS 지원이 메모리 사용량과 높은 동시성에서의 넓은 꼬리보다 중요할 때 팀은 Node.js를 고릅니다.",
            "- エコシステムの成熟度と LTS サポートがメモリ使用量や高並行時の広い末尾より重要であるとき、チームは Node.js を選びます。",
            "- Los equipos eligen Node.js cuando la madurez del ecosistema y el soporte LTS pesan más que el uso de memoria y las colas anchas en alta concurrencia.",
        )
    )
    prac.append(
        T(
            "- Kotlin подходит JVM-сервисам на Ktor в командах с готовым Java стеком. Корутины упрощают конкурентный код в этих сервисах.",
            "- Kotlin suits JVM services on Ktor in teams with a ready Java stack. Coroutines simplify concurrent code in those services.",
            "- Το Kotlin ταιριάζει σε υπηρεσίες JVM σε Ktor σε ομάδες με έτοιμη στοίβα Java. Τα coroutines απλοποιούν τον ταυτόχρονο κώδικα σε αυτές τις υπηρεσίες.",
            "- Kotlin 适合有现成 Java 技术栈的团队中基于 Ktor 的 JVM 服务。协程简化了这些服务中的并发代码。",
            "- Kotlin은 준비된 Java 스택을 지닌 팀의 Ktor JVM 서비스에 맞습니다. 코루틴은 그런 서비스의 동시 코드를 단순화합니다.",
            "- Kotlin は用意された Java スタックを持つチームの Ktor JVM サービスに合います。コルーチンはそれらのサービスにおける並行コードを簡素化します。",
            "- Kotlin encaja en servicios JVM en Ktor en equipos con un stack Java listo. Las corutinas simplifican el código concurrente en esos servicios.",
        )
    )
    practical = "\n".join(prac) + "\n\n"
    return new_obs, win_table, parity, portraits, practical


def repl_between(s, start_marker, end_marker, new):
    a = s.index(start_marker)
    b = s.index(end_marker, a)
    return s[:a] + new + s[b:]


L10N = {
    "en": {
        "file": "README.md",
        "obs_start": "## What the measurements show",
        "obs_end": "## Non-equivalences we do not level out",
        "win_start": "## Which stack wins where",
        "parity_start": "### Resource parity",
        "portraits_start": "## Stack portraits",
        "practical_start": "## Practical selection rule",
        "practical_end": "## Methodology and limitations",
    },
    "ru": {
        "file": "README.ru.md",
        "obs_start": "## Что показывают замеры",
        "obs_end": "## Неэквивалентности, которые не выравниваем",
        "win_start": "## Какой стек где выигрывает",
        "parity_start": "### Паритет ресурсов",
        "portraits_start": "## Портреты стеков",
        "practical_start": "## Практическое правило выбора",
        "practical_end": "## Методика и ограничения",
    },
    "el": {
        "file": "README.el.md",
        "obs_start": "## Τι δείχνουν οι μετρήσεις",
        "obs_end": "## Μη ισοδυναμίες που δεν εξομαλύνουμε",
        "win_start": "## Ποια στοίβα κερδίζει πού",
        "parity_start": "### Ισοδυναμία πόρων",
        "portraits_start": "## Πορτρέτα στοίβων",
        "practical_start": "## Πρακτικός κανόνας επιλογής",
        "practical_end": "## Μεθοδολογία και περιορισμοί",
    },
    "zh": {
        "file": "README.zh.md",
        "obs_start": "## 测量结果显示什么",
        "obs_end": "## 不予抹平的不可比之处",
        "win_start": "## 各技术栈在何处胜出",
        "parity_start": "### 资源等价性",
        "portraits_start": "## 技术栈画像",
        "practical_start": "## 实用选型规则",
        "practical_end": "## 方法与局限",
    },
    "ko": {
        "file": "README.ko.md",
        "obs_start": "## 측정 결과가 보여주는 것",
        "obs_end": "## 평준화하지 않는 비동등성",
        "win_start": "## 어떤 스택이 어디서 승리하는가",
        "parity_start": "### 자원 동등성",
        "portraits_start": "## 스택 초상",
        "practical_start": "## 실무 선택 규칙",
        "practical_end": "## 방법론과 한계",
    },
    "ja": {
        "file": "README.ja.md",
        "obs_start": "## 測定結果が示すもの",
        "obs_end": "## 平準化しない非等価性",
        "win_start": "## どのスタックがどこで勝つか",
        "parity_start": "### リソース同等性",
        "portraits_start": "## スタックの肖像",
        "practical_start": "## 実務上の選択ルール",
        "practical_end": "## 方法と限界",
    },
    "es": {
        "file": "README.es.md",
        "obs_start": "## Qué muestran las mediciones",
        "obs_end": "## No equivalencias que no nivelamos",
        "win_start": "## Qué pila gana dónde",
        "parity_start": "### Paridad de recursos",
        "portraits_start": "## Retratos de las pilas",
        "practical_start": "## Regla práctica de selección",
        "practical_end": "## Metodología y limitaciones",
    },
}

for lang, cfg in L10N.items():
    new_obs, win_table, parity, portraits, practical = build(lang)
    p = Path(cfg["file"])
    s = p.read_text()
    s = repl_between(s, cfg["obs_start"], cfg["obs_end"], new_obs + "\n")
    s = repl_between(s, cfg["win_start"], cfg["parity_start"], win_table)
    s = repl_between(s, cfg["parity_start"], cfg["portraits_start"], parity)
    s = repl_between(s, cfg["portraits_start"], cfg["practical_start"], portraits)
    s = repl_between(s, cfg["practical_start"], cfg["practical_end"], practical)
    p.write_text(s)
print("root READMEs regenerated")
