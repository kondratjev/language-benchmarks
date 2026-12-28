import json, re, statistics
from pathlib import Path

rw = json.load(open("realworld/results/raw.json"))
d = rw["languages"]
L = rw["meta"]["languages"]
_REG = {e["id"]: e for e in json.load(open("langs.json"))["langs"]}
DISP = {lid: _REG[lid]["name"] for lid in _REG}


def num(v):
    return f"{v:,.0f}".replace(",", " ")


def kf(v):
    return f"{v / 1000:.1f}k" if v >= 1000 else (f"{v:.1f}" if v < 100 else f"{v:.0f}")


def e(l, sc):
    return d[l]["endpoints"][sc]


def m(l, sc):
    return e(l, sc)["median"]


def tr(lang, ru, en, el, zh, ko, ja, es=None):
    return {
        "en": en,
        "ru": ru,
        "el": el,
        "zh": zh,
        "ko": ko,
        "ja": ja,
        "es": es if es is not None else en,
    }[lang]


def sweep_row(l, c):
    return next((r for r in d[l].get("sweep", []) if r.get("concurrency") == c), None)


def rps(l, sc):
    return m(l, sc)["rps"]


def order(sc):
    return sorted(L, key=lambda l: -rps(l, sc))


LANG_CFG = {
    "ru": {
        "path": "realworld/README.ru.md",
        "mixed_hdr": "| lang | total RPS | db_read p99 изолированно | mixed read p99 | деградация | mixed read p50/p95 | mixed QR p99 |",
        "transfer_heading": "### Transfer FOR UPDATE (10 горячих счетов)",
        "obs_heading": "## Наблюдения",
        "next_heading": "## Запуск и ограничения",
    },
    "en": {
        "path": "realworld/README.md",
        "mixed_hdr": "| lang | total RPS | db_read p99 isolated | mixed read p99 | degradation | mixed read p50/p95 | mixed QR p99 |",
        "transfer_heading": "### Transfer FOR UPDATE (10 hot accounts)",
        "obs_heading": "## Observations",
        "next_heading": "## Run and limitations",
    },
    "el": {
        "path": "realworld/README.el.md",
        "mixed_hdr": "| lang | total RPS | db_read p99 απομονωμένο | mixed read p99 | υποβάθμιση | mixed read p50/p95 | mixed QR p99 |",
        "transfer_heading": "### Transfer FOR UPDATE (10 θερμοί λογαριασμοί)",
        "obs_heading": "## Παρατηρήσεις",
        "next_heading": "## Εκτέλεση και περιορισμοί",
    },
    "zh": {
        "path": "realworld/README.zh.md",
        "mixed_hdr": "| lang | total RPS | db_read p99 隔离 | mixed read p99 | 退化 | mixed read p50/p95 | mixed QR p99 |",
        "transfer_heading": "### Transfer FOR UPDATE（10 个热点账户）",
        "obs_heading": "## 观察结果",
        "next_heading": "## 运行与限制",
    },
    "ko": {
        "path": "realworld/README.ko.md",
        "mixed_hdr": "| lang | total RPS | db_read p99 격리 | mixed read p99 | 저하도 | mixed read p50/p95 | mixed QR p99 |",
        "transfer_heading": "### Transfer FOR UPDATE (핫 계정 10개)",
        "obs_heading": "## 관찰 결과",
        "next_heading": "## 실행과 제한 사항",
    },
    "ja": {
        "path": "realworld/README.ja.md",
        "mixed_hdr": "| lang | total RPS | db_read p99 単独 | mixed read p99 | 劣化 | mixed read p50/p95 | mixed QR p99 |",
        "transfer_heading": "### Transfer FOR UPDATE（ホット アカウント 10 件）",
        "obs_heading": "## 観察結果",
        "next_heading": "## 実行と制限事項",
    },
    "es": {
        "path": "realworld/README.es.md",
        "mixed_hdr": "| lang | total RPS | db_read p99 aislado | mixed read p99 | degradación | mixed read p50/p95 | mixed QR p99 |",
        "transfer_heading": "### Transfer FOR UPDATE (10 cuentas calientes)",
        "obs_heading": "## Observaciones",
        "next_heading": "## Ejecución y limitaciones",
    },
}


def replace_table_between(s, header_start, new_rows):
    lines = s.splitlines()
    idx = None
    for i, l in enumerate(lines):
        if l.startswith(header_start):
            idx = i
            break
    assert idx is not None, header_start
    j = idx + 2
    while j < len(lines) and lines[j].startswith("|"):
        j += 1
    lines[idx + 2 : j] = new_rows
    return "\n".join(lines) + "\n"


def replace_after_heading(s, heading, new_rows):
    lines = s.splitlines()
    hi = None
    for i, l in enumerate(lines):
        if l.strip() == heading:
            hi = i
            break
    assert hi is not None, heading
    ti = None
    for j in range(hi, min(hi + 5, len(lines))):
        if lines[j].startswith("|"):
            ti = j
            break
    assert ti is not None, heading
    end = ti + 2
    while end < len(lines) and lines[end].startswith("|"):
        end += 1
    lines[ti + 2 : end] = new_rows
    return "\n".join(lines) + "\n"


def sync(lang):
    cfg = LANG_CFG[lang]
    p = Path(cfg["path"])
    s = p.read_text()

    # 1) throughput table
    lines = s.splitlines()
    start = None
    for i, l in enumerate(lines):
        if l.startswith("| scenario | go | rust | kotlin | node | bun | bun-aot |"):
            start = i
            break
    assert start is not None
    hdr_cells = [c.strip() for c in lines[start].strip().strip("|").split("|")]
    if "cpp" not in hdr_cells:
        lines[start] = lines[start].rstrip() + " cpp |"
        lines[start + 1] = lines[start + 1].rstrip() + "---:|"
    i = start + 2
    n = 0
    while i < len(lines) and lines[i].startswith("|"):
        cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
        sc = cells[0]
        if sc in d["go"]["endpoints"]:
            if len(cells) - 1 < len(L):
                cells += [""] * (len(L) - (len(cells) - 1))
            for ci, l in enumerate(L, start=1):
                v = rps(l, sc)
                cells[ci] = num(v) if v >= 100 else f"{v:.1f}"
            lines[i] = "| " + " | ".join(cells) + " |"
            n += 1
        i += 1
    assert n == 38, n
    s = "\n".join(lines) + "\n"

    argon_rows = []
    for l in sorted(L, key=lambda l: -m(l, "argon2")["rps"]):
        mm = m(l, "argon2")
        post = e(l, "argon2").get("post_anon_mib", 0.0)
        ret = post / mm["peak_anon_mib"] * 100 if mm["peak_anon_mib"] else 0
        _pk = (
            f"{mm['peak_anon_mib']:.1f}" if mm.get("peak_anon_mib") is not None else "—"
        )
        argon_rows.append(
            f"| {l} | {mm['rps']:.0f} | {mm['p50_ms']:,.1f} | {mm['p99_ms']:,.1f} | {_pk} | {post:.1f} / {ret:.0f}% |".replace(
                ",", " "
            )
        )
    s = replace_table_between(
        s, "| lang | RPS | p50, ms | p99, ms | peak, MiB | post-load, MiB |", argon_rows
    )

    mixed_rows = []
    for l in order("mixed"):
        ee = e(l, "mixed")
        rd = ee["routes"]["read"]
        iso = m(l, "db_read")["p99_ms"]
        mixed_rows.append(
            f"| {l} | {num(ee['median']['rps'])} | {iso:.2f} | {rd['p99_ms']:.2f} | {rd['p99_ms'] / iso:.2f}× | {rd['p50_ms']:.2f} / {rd['p95_ms']:.2f} | {ee['routes']['qr']['p99_ms']:.2f} |"
        )
    s = replace_table_between(s, cfg["mixed_hdr"], mixed_rows)

    tr_rows = [
        f"| {l} | {num(rps(l, 'transfer'))} | {m(l, 'transfer')['p99_ms']:.1f} |"
        for l in order("transfer")
    ]
    s = replace_after_heading(s, cfg["transfer_heading"], tr_rows)
    pl_rows = [
        f"| {l} | {num(rps(l, 'pipeline20'))} | {m(l, 'pipeline20')['p99_ms']:.1f} |"
        for l in order("pipeline20")
    ]
    s = replace_after_heading(s, "### Pipeline 20 SQL", pl_rows)
    sw_rows = []
    for l in sorted(L, key=lambda l: -(sweep_row(l, 1000) or {}).get("rps", 0)):
        sw = sweep_row(l, 1000)
        if sw is None:
            sw_rows.append(
                f"| {l} | — | — | {d[l]['idle_anon_mib']:.1f} | {d[l]['cold_start_ms']:.0f} |"
            )
        else:
            sw_rows.append(
                f"| {l} | {num(sw['rps'])} | {sw['p99_ms']:.0f} | {d[l]['idle_anon_mib']:.1f} | {d[l]['cold_start_ms']:.0f} |"
            )
    s = replace_after_heading(s, "### Sweep c=1000, idle, cold start", sw_rows)

    # line24 (Bun AOT paragraph)
    metrics = [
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

    def blist(names):
        if lang == "zh":
            return (
                "、".join(names[:-1]) + " 和 " + names[-1]
                if len(names) > 1
                else names[0]
            )
        if lang == "en":
            return (
                ", ".join(names[:-1]) + ", and " + names[-1]
                if len(names) > 1
                else names[0]
            )
        if lang == "el":
            return (
                ", ".join(names[:-1]) + " και " + names[-1]
                if len(names) > 1
                else names[0]
            )
        if lang == "ko":
            return (
                ", ".join(names[:-1]) + " 및 " + names[-1]
                if len(names) > 1
                else names[0]
            )
        if lang == "ja":
            return (
                "、".join(names[:-1]) + " および " + names[-1]
                if len(names) > 1
                else names[0]
            )
        if lang == "es":
            return (
                ", ".join(names[:-1]) + " y " + names[-1]
                if len(names) > 1
                else names[0]
            )
        return ", ".join(names[:-1]) + " и " + names[-1] if len(names) > 1 else names[0]

    aot_names = [f"`{sc}`" for sc in metrics if rps("bun-aot", sc) >= rps("bun", sc)]
    jit_names = [f"`{sc}`" for sc in metrics if rps("bun-aot", sc) < rps("bun", sc)]
    if lang == "en":
        line24 = (
            "Bun AOT builds the same `server.ts` and dependencies as Bun JIT. "
            "The build runs `bun compile --trim --no-compile-function-source --obfuscate` with Bun 1.5.0. "
            "`Dockerfile.aot` packages the output as a standalone binary. "
            "The runtime image is `alpine:3.20` with `libstdc++` and `libgcc`. "
            "The bench runs two AOT processes. AOT uses less idle memory and starts faster. "
            "The sweep at c=1000 lands close for both builds. "
            "AOT leads in "
            + blist(aot_names)
            + ". JIT leads in "
            + blist(jit_names)
            + ". "
            "In `../micro`, AOT leads almost everywhere. JIT leads on `gzip`, `msgpack`, `ed25519`, and `base64`, plus `html`."
        )
        bun_pat = r"Bun AOT builds the same `server\.ts`.*?plus `html`\."
    elif lang == "el":
        line24 = (
            "Bun AOT χτίζει το ίδιο `server.ts` και τις ίδιες εξαρτήσεις με το Bun JIT. "
            "Η κατασκευή εκτελεί `bun compile --trim --no-compile-function-source --obfuscate` με Bun 1.5.0. "
            "`Dockerfile.aot` συσκευάζει την έξοδο ως αυτόνομο δυαδικό αρχείο. "
            "Η εικόνα χρόνου εκτέλεσης είναι `alpine:3.20` με `libstdc++` και `libgcc`. "
            "Το bench εκτελεί δύο διεργασίες AOT. Το AOT χρησιμοποιεί λιγότερη μνήμη idle και ξεκινά πιο γρήγορα. "
            "Η σάρωση στο c=1000 δίνει κοντινά αποτελέσματα και για τις δύο κατασκευές. "
            "Το AOT προηγείται στα "
            + blist(aot_names)
            + ". Το JIT προηγείται στα "
            + blist(jit_names)
            + ". "
            "Στο `../micro`, το AOT προηγείται σχεδόν παντού. Το JIT προηγείται στα `gzip`, `msgpack`, `ed25519` και `base64`, καθώς και στο `html`."
        )
        bun_pat = r"Bun AOT χτίζει το ίδιο `server\.ts`.*?καθώς και στο `html`\."
    elif lang == "es":
        line24 = (
            "Bun AOT compila el mismo `server.ts` y las mismas dependencias que Bun JIT. "
            "La compilación ejecuta `bun compile --trim --no-compile-function-source --obfuscate` con Bun 1.5.0. "
            "`Dockerfile.aot` empaqueta la salida como un binario independiente. "
            "La imagen de ejecución es `alpine:3.20` con `libstdc++` y `libgcc`. "
            "El bench ejecuta dos procesos AOT. AOT usa menos memoria en reposo y arranca más rápido. "
            "El barrido en c=1000 deja resultados cercanos para ambas compilaciones. "
            "AOT lidera en "
            + blist(aot_names)
            + ". JIT lidera en "
            + blist(jit_names)
            + ". "
            "En `../micro`, AOT lidera casi en todas partes. JIT lidera en `gzip`, `msgpack`, `ed25519` y `base64`, además de `html`."
        )
        bun_pat = r"Bun AOT compila el mismo `server\.ts`.*?además de `html`\."
    elif lang == "zh":
        line24 = (
            "Bun AOT 使用与 Bun JIT 相同的 `server.ts` 和依赖项构建。 "
            "构建使用 Bun 1.5.0 运行 `bun compile --trim --no-compile-function-source --obfuscate`。 "
            "`Dockerfile.aot` 将输出打包为独立二进制文件。 "
            "运行时镜像为带 `libstdc++` 和 `libgcc` 的 `alpine:3.20`。 "
            "基准运行两个 AOT 进程。AOT 使用更少的空闲内存，启动也更快。 "
            "c=1000 的扫描中两种构建的结果接近。 "
            "AOT 在 "
            + blist(aot_names)
            + " 中领先。JIT 在 "
            + blist(jit_names)
            + " 中领先。 "
            "在 `../micro` 中，AOT 几乎在所有场景领先。JIT 在 `gzip`、`msgpack`、`ed25519` 和 `base64` 以及 `html` 中领先。"
        )
        bun_pat = r"Bun AOT 使用与 Bun JIT 相同的 `server\.ts`.*?以及 `html` 中领先。"
    elif lang == "ko":
        line24 = (
            "Bun AOT는 Bun JIT와 동일한 `server.ts`와 의존성을 빌드한다. "
            "빌드는 Bun 1.5.0에서 `bun compile --trim --no-compile-function-source --obfuscate`를 실행한다. "
            "`Dockerfile.aot`는 출력을 독립 실행형 바이너리로 패키징한다. "
            "런타임 이미지는 `libstdc++`와 `libgcc`를 갖춘 `alpine:3.20`이다. "
            "벤치는 AOT 프로세스 두 개를 실행한다. AOT는 유휴 메모리를 적게 사용하고 더 빨리 시작한다. "
            "c=1000 스윕에서는 두 빌드 모두 비슷한 결과를 보인다. "
            "AOT는 "
            + blist(aot_names)
            + "에서 앞선다. JIT는 "
            + blist(jit_names)
            + "에서 앞선다. "
            "`../micro`에서는 AOT가 거의 모든 항목에서 앞선다. JIT는 `gzip`, `msgpack`, `ed25519`, `base64`와 `html`에서 앞선다."
        )
        bun_pat = r"Bun AOT는 Bun JIT와 동일한 `server\.ts`.*?`html`에서 앞선다\."
    elif lang == "ja":
        line24 = (
            "Bun AOTは、Bun JITと同じ `server.ts` と依存関係をビルドする。"
            "ビルドは Bun 1.5.0 で `bun compile --trim --no-compile-function-source --obfuscate` を実行する。"
            "`Dockerfile.aot` は出力をスタンドアロン バイナリとしてパッケージ化する。"
            "ランタイム イメージは `libstdc++` と `libgcc` を備えた `alpine:3.20` である。"
            "ベンチは二つのAOTプロセスを実行する。AOTはアイドルメモリを少なく使い、起動も速い。"
            "c=1000 のスイープでは両ビルドとも似た結果になる。"
            "AOTは "
            + blist(aot_names)
            + " でリードする。JITは "
            + blist(jit_names)
            + " でリードする。"
            "`../micro` では AOT がほぼ全項目でリードする。JITは `gzip`、`msgpack`、`ed25519`、`base64` および `html` でリードする。"
        )
        bun_pat = (
            r"Bun AOTは、Bun JITと同じ `server\.ts`.*?および `html` でリードする。"
        )
    else:
        line24 = (
            "Bun AOT собирает тот же `server.ts` и те же зависимости, что Bun JIT. "
            "Сборка запускает `bun compile --trim --no-compile-function-source --obfuscate` на Bun 1.5.0. "
            "`Dockerfile.aot` упаковывает результат в автономный бинарь. "
            "Runtime образ это `alpine:3.20` с `libstdc++` и `libgcc`. "
            "Стенд запускает два процесса AOT. AOT держит меньше памяти в idle и стартует быстрее. "
            "Sweep при c=1000 даёт близкие цифры у обеих сборок. "
            "AOT лидирует в "
            + blist(aot_names)
            + ". JIT лидирует в "
            + blist(jit_names)
            + ". "
            "В `../micro` AOT лидирует почти везде. JIT лидирует на `gzip`, `msgpack`, `ed25519` и `base64`, плюс `html`."
        )
        bun_pat = r"Bun AOT собирает тот же `server\.ts`.*?плюс `html`\."
    s, _n = re.subn(bun_pat, lambda _m: line24, s, count=1, flags=re.S)
    assert _n == 1, f"Bun paragraph not matched ({lang})"
    # observations
    obs = []
    mp = order("mixed")
    obs.append(
        tr(
            lang,
            f"- В `mixed` лидируют {DISP[mp[0]]}, {DISP[mp[1]]}, {DISP[mp[2]]} и {DISP[mp[3]]}. Дальше идёт {DISP[mp[4]]}. Деградация делит mixed read p99 на изолированный db_read p99. Значения ниже 1× означают более ровный mixed прогон. Такой профиль дают JIT, разогрев и шум. Значения выше 1× указывают на насыщение event loop или CPU.",
            f"- In `mixed`, {DISP[mp[0]]}, {DISP[mp[1]]}, {DISP[mp[2]]}, and {DISP[mp[3]]} lead the throughput table. {DISP[mp[4]]} follows them. Degradation divides mixed read p99 by isolated db_read p99. Values under 1× mean the mixed run stayed smoother. JIT warmup and noise can produce that shape. Values over 1× point to event loop or CPU saturation.",
            f"- Στο `mixed`, {DISP[mp[0]]}, {DISP[mp[1]]}, {DISP[mp[2]]} και {DISP[mp[3]]} προηγούνται στον πίνακα διεπερασματικότητας. Ακολουθεί το {DISP[mp[4]]}. Η υποβάθμιση διαιρεί το mixed read p99 με το απομονωμένο db_read p99. Τιμές κάτω από 1× σημαίνουν ομαλότερη εκτέλεση του mixed. Η προθέρμανση του JIT και ο θόρυβος μπορούν να δώσουν αυτό το σχήμα. Τιμές πάνω από 1× δείχνουν κορεσμό του event loop ή της CPU.",
            f"- 在 `mixed` 中，{DISP[mp[0]]}、{DISP[mp[1]]}、{DISP[mp[2]]} 和 {DISP[mp[3]]} 领先吞吐量表。{DISP[mp[4]]} 紧随其后。退化值等于 mixed 读取 p99 除以隔离的 db_read p99。低于 1× 表示 mixed 运行更平稳。JIT 预热和噪声可能形成这种形态。高于 1× 表示事件循环或 CPU 已饱和。",
            f"- `mixed`에서는 {DISP[mp[0]]}, {DISP[mp[1]]}, {DISP[mp[2]]}, {DISP[mp[3]]}가 처리량 표를 이끈다. {DISP[mp[4]]}가 그 뒤를 따른다. 저하도는 mixed read p99를 격리된 db_read p99로 나눈 값이다. 1× 미만은 mixed 실행이 더 매끄럽게 유지됐다는 뜻이다. JIT 워밍업과 노이즈가 그런 형태를 만들 수 있다. 1× 초과는 이벤트 루프 또는 CPU 포화를 가리킨다.",
            f"- `mixed` では {DISP[mp[0]]}、{DISP[mp[1]]}、{DISP[mp[2]]}、{DISP[mp[3]]} がスループット表をリードする。{DISP[mp[4]]} がそれに続く。劣化は mixed read p99 を単独の db_read p99 で割った値である。1× 未満は mixed 実行がより滑らかだったことを意味する。JIT のウォームアップとノイズがその形を作ることがある。1× 超はイベント ループまたは CPU の飽和を示す。",
            f"- En `mixed`, {DISP[mp[0]]}, {DISP[mp[1]]}, {DISP[mp[2]]} y {DISP[mp[3]]} lideran la tabla de rendimiento. {DISP[mp[4]]} los sigue. La degradación divide la p99 de lectura de mixed entre la p99 de db_read aislado. Valores por debajo de 1× significan que la ejecución mixed se mantuvo más suave. El calentamiento de JIT y el ruido pueden producir esa forma. Valores por encima de 1× apuntan a saturación del bucle de eventos o de la CPU.",
        )
    )
    t = order("transfer")
    obs.append(
        tr(
            lang,
            f"- `transfer` сохраняет каждую сумму балансов без изменений. Блокировки строк PostgreSQL на 10 горячих строках сериализуют работу. Таблицу transfer возглавляет {DISP[t[0]]}. Замыкает её {DISP[t[-1]]}. Полный порядок даёт таблица transfer выше.",
            f"- `transfer` keeps every balance sum unchanged. PostgreSQL row locks on 10 hot rows serialize the work. {DISP[t[0]]} tops the transfer table. {DISP[t[-1]]} closes it. The full order sits in the transfer table above.",
            f"- Το `transfer` διατηρεί κάθε άθροισμα υπολοίπων αμετάβλητο. Τα κλειδώματα γραμμών του PostgreSQL σε 10 θερμές γραμμές σειριοποιούν την εργασία. Το {DISP[t[0]]} βρίσκεται στην κορυφή του πίνακα transfer. Το {DISP[t[-1]]} τον κλείνει. Η πλήρης σειρά βρίσκεται στον πίνακα transfer παραπάνω.",
            f"- `transfer` 保持每个余额总和不变。10 个热点行上的 PostgreSQL 行锁将工作串行化。{DISP[t[0]]} 位居 transfer 表首位。{DISP[t[-1]]} 排在末位。完整顺序见上方的 transfer 表。",
            f"- `transfer`는 모든 잔액 합계를 그대로 유지한다. 핫 행 10개에 대한 PostgreSQL 행 잠금이 작업을 직렬화한다. {DISP[t[0]]}가 transfer 표 맨 위에 있다. {DISP[t[-1]]}가 맨 아래를 닫는다. 전체 순서는 위 transfer 표에 있다.",
            f"- `transfer` はすべての残高合計を変えずに保つ。ホット行10件に対する PostgreSQL の行ロックが作業を直列化する。{DISP[t[0]]} が transfer 表のトップである。{DISP[t[-1]]} が最後を閉じる。完全な順序は上の transfer 表にある。",
            f"- `transfer` mantiene inalterada cada suma de saldos. Los bloqueos de fila de PostgreSQL sobre 10 filas calientes serializan el trabajo. {DISP[t[0]]} encabeza la tabla transfer. {DISP[t[-1]]} la cierra. El orden completo está en la tabla transfer anterior.",
        )
    )
    pl = order("pipeline20")
    obs.append(
        tr(
            lang,
            f"- `pipeline20` ставит {DISP[pl[0]]} первым. Замыкает таблицу {DISP[pl[-1]]}. Таблица pipeline выше перечисляет все результаты.",
            f"- `pipeline20` ranks {DISP[pl[0]]} first. {DISP[pl[-1]]} closes the table. The pipeline table above lists every result.",
            f"- Το `pipeline20` κατατάσσει πρώτο το {DISP[pl[0]]}. Το {DISP[pl[-1]]} κλείνει τον πίνακα. Ο πίνακας pipeline παραπάνω απαριθμεί κάθε αποτέλεσμα.",
            f"- `pipeline20` 将 {DISP[pl[0]]} 排在首位。{DISP[pl[-1]]} 排在表末。上方的 pipeline 表列出全部结果。",
            f"- `pipeline20`은 {DISP[pl[0]]}를 첫째로 둔다. {DISP[pl[-1]]}가 표를 닫는다. 위 pipeline 표가 모든 결과를 나열한다.",
            f"- `pipeline20` は {DISP[pl[0]]} を首位に置く。{DISP[pl[-1]]} が表を閉じる。上の pipeline 表がすべての結果を列挙する。",
            f"- `pipeline20` clasifica primero a {DISP[pl[0]]}. {DISP[pl[-1]]} cierra la tabla. La tabla pipeline anterior enumera todos los resultados.",
        )
    )
    cr = order("cache_read")
    cm = order("cache_mixed")
    obs.append(
        tr(
            lang,
            f"- Кэш читает Redis через singleflight в `cache_read`. `cache_mixed` смешивает один горячий ключ с множеством холодных ключей. {DISP[cr[0]]} лидирует в `cache_read`. {DISP[cm[0]]} лидирует в `cache_mixed`. {DISP[cr[-1]]} отстаёт в обоих кеш сценариях. PHP пропускает промахи кэша через распределённый Redis lock между 8 воркерами. Сетевой round trip замедляет этот путь. Остальные стеки разрешают промахи в процессе. Таблицы выше перечисляют throughput кэша и значения p99.",
            f"- Cache reads hit Redis through singleflight in `cache_read`. `cache_mixed` mixes one hot key with many cold keys. {DISP[cr[0]]} leads `cache_read`. {DISP[cm[0]]} leads `cache_mixed`. {DISP[cr[-1]]} trails both cache scenarios. PHP routes cache misses through a distributed Redis lock across 8 workers. A network round trip slows that path. The other stacks resolve misses in process. Tables above list cache throughput and p99 values.",
            f"- Οι αναγνώσεις Cache φτάνουν στο Redis μέσω singleflight στο `cache_read`. Το `cache_mixed` αναμειγνύει ένα θερμό κλειδί με πολλά ψυχρά κλειδιά. Το {DISP[cr[0]]} προηγείται στο `cache_read`. Το {DISP[cm[0]]} προηγείται στο `cache_mixed`. Το {DISP[cr[-1]]} υστερεί και στα δύο σενάρια cache. Το PHP δρομολογεί τα cache miss μέσω κατανεμημένου κλειδώματος Redis σε 8 εργαζόμενους. Μια διαδρομή μετ' επιστροφής στο δίκτυο επιβραδύνει αυτή τη διαδρομή. Οι υπόλοιπες στοίβες επιλύουν τα miss εντός διεργασίας. Οι πίνακες παραπάνω απαριθμούν τη διεπερασματικότητα cache και τις τιμές p99.",
            f"- `cache_read` 通过 singleflight 从 Redis 读取缓存。`cache_mixed` 将一个热点键与许多冷键混合。{DISP[cr[0]]} 在 `cache_read` 中领先。{DISP[cm[0]]} 在 `cache_mixed` 中领先。{DISP[cr[-1]]} 在两个缓存场景中均落后。PHP 通过分布在 8 个 Worker 上的分布式 Redis 锁处理缓存未命中。一次网络往返会拖慢这条路径。其他技术栈在进程内解决未命中。上方表格列出缓存吞吐量和 p99 值。",
            f"- 캐시 읽기는 `cache_read`에서 singleflight를 통해 Redis를 친다. `cache_mixed`는 핫 키 하나와 콜드 키 다수를 섞는다. {DISP[cr[0]]}가 `cache_read`를 이끈다. {DISP[cm[0]]}가 `cache_mixed`를 이끈다. {DISP[cr[-1]]}가 두 캐시 시나리오 모두에서 뒤처진다. PHP는 워커 8개에 걸친 분산 Redis 잠금으로 캐시 미스를 라우팅한다. 네트워크 왕복이 그 경로를 늦춘다. 다른 스택들은 프로세스 내에서 미스를 해결한다. 위 표들은 캐시 처리량과 p99 값을 나열한다.",
            f"- キャッシュ読み取りは `cache_read` で singleflight を通じて Redis に当たる。`cache_mixed` はホット キー一つと多数のコールド キーを混ぜる。{DISP[cr[0]]} が `cache_read` をリードする。{DISP[cm[0]]} が `cache_mixed` をリードする。{DISP[cr[-1]]} は両方のキャッシュ シナリオで遅れる。PHP は8ワーカーにわたる分散 Redis ロックでキャッシュ ミスを処理する。ネットワーク往復がその経路を遅くする。他のスタックはプロセス内でミスを解決する。上の表はキャッシュ スループットと p99 値を列挙する。",
            f"- La caché lee Redis mediante singleflight en `cache_read`. `cache_mixed` mezcla una clave caliente con muchas claves frías. {DISP[cr[0]]} lidera `cache_read`. {DISP[cm[0]]} lidera `cache_mixed`. {DISP[cr[-1]]} va por detrás en ambos escenarios de caché. PHP encamina los fallos de caché mediante un bloqueo distribuido de Redis entre 8 workers. Un viaje de ida y vuelta por la red ralentiza esa ruta. Las demás pilas resuelven los fallos dentro del proceso. Las tablas anteriores enumeran el rendimiento de caché y los valores p99.",
        )
    )
    rp = sorted(L, key=lambda l: -(d[l].get("ramp", {}).get("max_clean_rps") or 0))
    obs.append(
        tr(
            lang,
            f"- Step-load поднимает открытый трафик ступенями. {DISP[rp[0]]} даёт самый высокий Max Clean RPS. {DISP[rp[-1]]} даёт самый низкий. Breaking Point отмечает первый шаг с ошибками выше 1% или ответами медленнее SLA 100 мс. Значения step-load лежат в `results/summary.md` и `../index.html`.",
            f"- Step-load climbs open loop traffic in steps. {DISP[rp[0]]} posts the highest Max Clean RPS. {DISP[rp[-1]]} posts the lowest. Breaking Point marks the first step with errors over 1% or responses slower than the 100 ms SLA. Step-load values live in `results/summary.md` and `../index.html`.",
            f"- Το Step-load ανεβάζει την κυκλοφορία ανοικτού βρόχου σε βήματα. Το {DISP[rp[0]]} σημειώνει το υψηλότερο Max Clean RPS. Το {DISP[rp[-1]]} σημειώνει το χαμηλότερο. Το Breaking Point σημειώνει το πρώτο βήμα με σφάλματα πάνω από 1% ή αποκρίσεις πιο αργές από το SLA 100 ms. Οι τιμές Step-load βρίσκονται στα `results/summary.md` και `../index.html`.",
            f"- Step-load 以阶梯方式提升开环流量。{DISP[rp[0]]} 达到最高的 Max Clean RPS。{DISP[rp[-1]]} 的值最低。Breaking Point 标记错误超过 1% 或响应慢于 100 ms SLA 的第一阶。Step-load 数值位于 `results/summary.md` 和 `../index.html` 中。",
            f"- Step-load는 오픈 루프 트래픽을 단계별로 올린다. {DISP[rp[0]]}가 가장 높은 Max Clean RPS를 기록한다. {DISP[rp[-1]]}가 가장 낮다. Breaking Point는 오류가 1%를 넘거나 응답이 100 ms SLA보다 느린 첫 단계를 표시한다. Step-load 값은 `results/summary.md`와 `../index.html`에 있다.",
            f"- Step-load はオープン ループ トラフィックをステップ状に登らせる。{DISP[rp[0]]} が最高の Max Clean RPS を出す。{DISP[rp[-1]]} が最低である。Breaking Point はエラーが1%を超えるかレスポンスが 100 ms SLA より遅い最初のステップをマークする。Step-load の値は `results/summary.md` と `../index.html` にある。",
            f"- Step-load eleva el tráfico en bucle abierto por pasos. {DISP[rp[0]]} registra el mayor Max Clean RPS. {DISP[rp[-1]]} registra el menor. Breaking Point marca el primer paso con errores por encima del 1% o respuestas más lentas que el SLA de 100 ms. Los valores de step-load están en `results/summary.md` y `../index.html`.",
        )
    )
    md = order("media")
    obs.append(
        tr(
            lang,
            f"- Запись media гоняет S3 PUT в MinIO плюс insert в PostgreSQL. {DISP[md[0]]} лидирует в таблице media. {DISP[md[-1]]} отстаёт. MinIO ограничивает сценарий на уровне 1 vCPU и 256 MiB. SDK клиенты добавляют накладные расходы CPU поверх работы MinIO. Диапазоны и значения по стекам лежат в строках media в `results/summary.md` и `../index.html`.",
            f"- Media writes run MinIO S3 PUT plus a PostgreSQL insert. {DISP[md[0]]} leads the media table. {DISP[md[-1]]} trails it. MinIO caps the scenario at 1 vCPU and 256 MiB. SDK clients add CPU overhead on top of MinIO work. Ranges and per stack values sit in the media rows of `results/summary.md` and `../index.html`.",
            f"- Οι εγγραφές media εκτελούν MinIO S3 PUT συν μια εισαγωγή PostgreSQL. Το {DISP[md[0]]} προηγείται στον πίνακα media. Το {DISP[md[-1]]} υστερεί. Το MinIO περιορίζει το σενάριο σε 1 vCPU και 256 MiB. Οι πελάτες SDK προσθέτουν επιβάρυνση CPU πάνω από την εργασία MinIO. Τα εύρη και οι τιμές ανά στοίβα βρίσκονται στις γραμμές media των `results/summary.md` και `../index.html`.",
            f"- Media 写入运行 MinIO S3 PUT 加一次 PostgreSQL 插入。{DISP[md[0]]} 在 media 表中领先。{DISP[md[-1]]} 落后。MinIO 将该场景限制在 1 vCPU 和 256 MiB。SDK 客户端在 MinIO 工作之上增加了 CPU 开销。各技术栈的范围和数值见 `results/summary.md` 和 `../index.html` 的 media 行。",
            f"- Media 쓰기는 MinIO S3 PUT와 PostgreSQL 삽입을 실행한다. {DISP[md[0]]}가 media 표를 이끈다. {DISP[md[-1]]}가 뒤처진다. MinIO는 시나리오를 1 vCPU와 256 MiB로 제한한다. SDK 클라이언트는 MinIO 작업 위에 CPU 오버헤드를 더한다. 범위와 스택별 값은 `results/summary.md`와 `../index.html`의 media 행에 있다.",
            f"- Media 書き込みは MinIO S3 PUT と PostgreSQL への挿入を実行する。{DISP[md[0]]} が media 表をリードする。{DISP[md[-1]]} が遅れる。MinIO はシナリオを 1 vCPU と 256 MiB に制限する。SDK クライアントは MinIO の作業の上に CPU オーバーヘッドを加える。範囲とスタックごとの値は `results/summary.md` と `../index.html` の media 行にある。",
            f"- Las escrituras de media ejecutan un PUT S3 de MinIO más una inserción en PostgreSQL. {DISP[md[0]]} lidera la tabla media. {DISP[md[-1]]} va por detrás. MinIO limita el escenario a 1 vCPU y 256 MiB. Los clientes SDK añaden sobrecarga de CPU al trabajo de MinIO. Los rangos y valores por pila están en las filas media de `results/summary.md` y `../index.html`.",
        )
    )
    au = order("auth")
    obs.append(
        tr(
            lang,
            f"- JWT auth подписывает и проверяет HS256 за 2 HTTP вызова. {DISP[au[0]]} лидирует в таблице auth. {DISP[au[-1]]} отстаёт. Таблицы выше перечисляют flows в секунду, p99 и пиковую память.",
            f"- JWT auth signs and verifies HS256 across 2 HTTP calls. {DISP[au[0]]} leads the auth table. {DISP[au[-1]]} trails it. Tables above list flows per second, p99, and peak memory.",
            f"- Το JWT auth υπογράφει και επαληθεύει HS256 σε 2 κλήσεις HTTP. Το {DISP[au[0]]} προηγείται στον πίνακα auth. Το {DISP[au[-1]]} υστερεί. Οι πίνακες παραπάνω απαριθμούν ροές ανά δευτερόλεπτο, p99 και μέγιστη μνήμη.",
            f"- JWT auth 完成 HS256 签名和验证，共使用 2 次 HTTP 调用。{DISP[au[0]]} 在 auth 表中领先。{DISP[au[-1]]} 落后。上方表格列出每秒流程数、p99 和峰值内存。",
            f"- JWT auth는 HS256에 HTTP 호출 2개로 서명하고 검증한다. {DISP[au[0]]}가 auth 표를 이끈다. {DISP[au[-1]]}가 뒤처진다. 위 표들은 초당 흐름, p99, 피크 메모리를 나열한다.",
            f"- JWT auth は HS256 に2回の HTTP 呼び出しで署名し検証する。{DISP[au[0]]} が auth 表をリードする。{DISP[au[-1]]} が遅れる。上の表は秒あたりのフロー、p99、ピークメモリを列挙する。",
            f"- JWT auth firma y verifica HS256 en 2 llamadas HTTP. {DISP[au[0]]} lidera la tabla auth. {DISP[au[-1]]} va por detrás. Las tablas anteriores enumeran flujos por segundo, p99 y memoria pico.",
        )
    )
    dj = order("db_join")
    bw = order("batch_write")
    obs.append(
        tr(
            lang,
            f"- `db_join` соединяет `links` и `link_stats` по 100 строкам. {DISP[dj[0]]} лидирует в таблице join. {DISP[dj[-1]]} отстаёт.",
            f"- `db_join` joins `links` and `link_stats` over 100 rows. {DISP[dj[0]]} leads the join table. {DISP[dj[-1]]} trails it.",
            f"- Το `db_join` συνδέει τα `links` και `link_stats` σε 100 γραμμές. Το {DISP[dj[0]]} προηγείται στον πίνακα join. Το {DISP[dj[-1]]} υστερεί.",
            f"- `db_join` 对 100 行联接 `links` 和 `link_stats`。{DISP[dj[0]]} 在联接表中领先。{DISP[dj[-1]]} 落后。",
            f"- `db_join`은 100행에 걸쳐 `links`와 `link_stats`를 조인한다. {DISP[dj[0]]}가 join 표를 이끈다. {DISP[dj[-1]]}가 뒤처진다.",
            f"- `db_join` は100行にわたって `links` と `link_stats` を結合する。{DISP[dj[0]]} が join 表をリードする。{DISP[dj[-1]]} が遅れる。",
            f"- `db_join` une `links` y `link_stats` sobre 100 filas. {DISP[dj[0]]} lidera la tabla join. {DISP[dj[-1]]} va por detrás.",
        )
    )
    obs.append(
        tr(
            lang,
            f"- `batch_write` пишет 20 строк одним multi-row INSERT на 40 параметров. {DISP[bw[0]]} лидирует в таблице batch. {DISP[bw[-1]]} отстаёт.",
            f"- `batch_write` writes 20 rows in one multi-row INSERT with 40 parameters. {DISP[bw[0]]} leads the batch table. {DISP[bw[-1]]} trails it.",
            f"- Το `batch_write` γράφει 20 γραμμές σε ένα multi-row INSERT με 40 παραμέτρους. Το {DISP[bw[0]]} προηγείται στον πίνακα batch. Το {DISP[bw[-1]]} υστερεί.",
            f"- `batch_write` 写入 20 行，使用一条带 40 个参数的多行 INSERT。{DISP[bw[0]]} 在 batch 表中领先。{DISP[bw[-1]]} 落后。",
            f"- `batch_write`는 다중 행 INSERT 하나로 20행을 쓰며 매개변수는 40개이다. {DISP[bw[0]]}가 batch 표를 이끈다. {DISP[bw[-1]]}가 뒤처진다.",
            f"- `batch_write` は multi-row INSERT 一つで20行を書き、パラメータは40個である。{DISP[bw[0]]} が batch 表をリードする。{DISP[bw[-1]]} が遅れる。",
            f"- `batch_write` escribe 20 filas en un único INSERT multi-row con 40 parámetros. {DISP[bw[0]]} lidera la tabla batch. {DISP[bw[-1]]} va por detrás.",
        )
    )
    mr = order("media_read")
    lj = order("large_json")
    obs.append(
        tr(
            lang,
            f"- `media_read` читает засеянный объект из MinIO через S3 клиент каждого стека. {DISP[mr[0]]} лидирует в таблице. {DISP[mr[-1]]} отстаёт.",
            f"- `media_read` reads the seeded object from MinIO through each stack S3 client. {DISP[mr[0]]} leads the table. {DISP[mr[-1]]} trails it.",
            f"- Το `media_read` διαβάζει το σπαρμένο αντικείμενο από το MinIO μέσω του πελάτη S3 κάθε στοίβας. Το {DISP[mr[0]]} προηγείται στον πίνακα. Το {DISP[mr[-1]]} υστερεί.",
            f"- `media_read` 通过每个技术栈的 S3 客户端从 MinIO 读取预置对象。{DISP[mr[0]]} 在表中领先。{DISP[mr[-1]]} 落后。",
            f"- `media_read`는 각 스택의 S3 클라이언트로 MinIO에서 시드한 객체를 읽는다. {DISP[mr[0]]}가 표를 이끈다. {DISP[mr[-1]]}가 뒤처진다.",
            f"- `media_read` は各スタックの S3 クライアントを通じて MinIO からシード済みオブジェクトを読む。{DISP[mr[0]]} が表をリードする。{DISP[mr[-1]]} が遅れる。",
            f"- `media_read` lee el objeto sembrado desde MinIO mediante el cliente S3 de cada pila. {DISP[mr[0]]} lidera la tabla. {DISP[mr[-1]]} va por detrás.",
        )
    )
    obs.append(
        tr(
            lang,
            f"- `large_json` сериализует 2000 объектов. {DISP[lj[0]]} лидирует в таблице. {DISP[lj[-1]]} отстаёт. Сериализация определяет этот сценарий.",
            f"- `large_json` serializes 2000 objects. {DISP[lj[0]]} leads the table. {DISP[lj[-1]]} trails it. Serialization dominates this scenario.",
            f"- Το `large_json` σειριοποιεί 2000 αντικείμενα. Το {DISP[lj[0]]} προηγείται στον πίνακα. Το {DISP[lj[-1]]} υστερεί. Η σειριοποίηση κυριαρχεί σε αυτό το σενάριο.",
            f"- `large_json` 序列化 2000 个对象。{DISP[lj[0]]} 在表中领先。{DISP[lj[-1]]} 落后。序列化主导了这个场景。",
            f"- `large_json`은 객체 2000개를 직렬화한다. {DISP[lj[0]]}가 표를 이끈다. {DISP[lj[-1]]}가 뒤처진다. 직렬화가 이 시나리오를 지배한다.",
            f"- `large_json` は2000オブジェクトを直列化する。{DISP[lj[0]]} が表をリードする。{DISP[lj[-1]]} が遅れる。直列化がこのシナリオを支配する。",
            f"- `large_json` serializa 2000 objetos. {DISP[lj[0]]} lidera la tabla. {DISP[lj[-1]]} va por detrás. La serialización domina este escenario.",
        )
    )
    qr = order("qr")
    obs.append(
        tr(
            lang,
            f"- Генерацию QR каждый стек делает сам. Каждый стек строит QR v2-M с mask 0 и 1-bit PNG. Декодированные пиксели совпадают между стеками. Хеш пикселей в разделе ограничений идентифицирует общее изображение. {DISP[qr[0]]} лидирует в таблице qr. {DISP[qr[-1]]} отстаёт. Python предрассчитывает GF таблицы и layout. Go держит пул буферов и сжимает zlib BestSpeed.",
            f"- Each stack generates QR codes itself. Each stack builds QR v2-M with mask 0 and a 1-bit PNG. Decoded pixels match across stacks. The pixel hash in the limitations section identifies the shared image. {DISP[qr[0]]} leads the qr table. {DISP[qr[-1]]} trails it. Python precomputes GF tables and the layout. Go pools buffers and compresses with zlib BestSpeed.",
            f"- Κάθε στοίβα παράγει η ίδια τους κωδικούς QR. Κάθε στοίβα χτίζει QR v2-M με mask 0 και PNG 1-bit. Τα αποκωδικοποιημένα pixels ταιριάζουν μεταξύ στοίβων. Το hash pixels στην ενότητα περιορισμών ταυτοποιεί την κοινή εικόνα. Το {DISP[qr[0]]} προηγείται στον πίνακα qr. Το {DISP[qr[-1]]} υστερεί. Το Python προϋπολογίζει πίνακες GF και τη διάταξη. Το Go συγκεντρώνει buffers και συμπιέζει με zlib BestSpeed.",
            f"- 每个技术栈自行生成 QR 码。每个技术栈构建 QR v2-M，mask 为 0，配有 1-bit PNG。各技术栈解码出的像素一致。限制一节中的像素哈希标识了共享图像。{DISP[qr[0]]} 在 qr 表中领先。{DISP[qr[-1]]} 落后。Python 预计算 GF 表和版式。Go 使用缓冲池，并以 zlib BestSpeed 压缩。",
            f"- 각 스택은 QR 코드를 스스로 생성한다. 각 스택은 QR v2-M(mask 0)과 1-bit PNG를 만든다. 디코딩한 픽셀이 스택 간에 일치한다. 제한 사항 절의 픽셀 해시가 공유 이미지를 식별한다. {DISP[qr[0]]}가 qr 표를 이끈다. {DISP[qr[-1]]}가 뒤처진다. Python은 GF 표와 레이아웃을 사전 계산한다. Go는 버퍼를 풀링하고 zlib BestSpeed로 압축한다.",
            f"- 各スタックは QR コードを自分で生成する。各スタックは QR v2-M（mask 0）と 1-bit PNG を作る。デコードしたピクセルはスタック間で一致する。制限事項の節のピクセル ハッシュが共有イメージを識別する。{DISP[qr[0]]} が qr 表をリードする。{DISP[qr[-1]]} が遅れる。Python は GF 表とレイアウトを事前計算する。Go はバッファをプールし zlib BestSpeed で圧縮する。",
            f"- Cada pila genera los códigos QR por sí misma. Cada pila construye QR v2-M con mask 0 y un PNG de 1-bit. Los píxeles decodificados coinciden entre pilas. El hash de píxeles en la sección de limitaciones identifica la imagen compartida. {DISP[qr[0]]} lidera la tabla qr. {DISP[qr[-1]]} va por detrás. Python precalcula las tablas GF y el diseño. Go agrupa buffers y comprime con zlib BestSpeed.",
        )
    )
    _err_scs = [
        sc
        for sc in d[L[0]]["endpoints"]
        if sum(m(l, sc).get("errors", 0) or 0 for l in L) > 0
    ]
    _peak_max = max(
        ee["median"]["peak_anon_mib"]
        for l in L
        for ee in d[l]["endpoints"].values()
        if ee["median"].get("peak_anon_mib") is not None
    )
    _err_list = ", ".join(f"`{sc}`" for sc in _err_scs)
    if lang == "en":
        _err_sent = (
            f"Errors show up in {_err_list} streaming establishment."
            if _err_scs
            else "No scenario recorded errors."
        )
        _peak_sent = (
            "No run crossed the 512 MiB limit."
            if _peak_max <= 512
            else "Some runs crossed the 512 MiB limit."
        )
    elif lang == "el":
        _err_sent = (
            f"Σφάλματα εμφανίζονται στα {_err_list} κατά την εγκατάσταση streaming."
            if _err_scs
            else "Κανένα σενάριο δεν κατέγραψε σφάλματα."
        )
        _peak_sent = (
            "Καμία εκτέλεση δεν ξεπέρασε το όριο 512 MiB."
            if _peak_max <= 512
            else "Ορισμένες εκτελέσεις ξεπέρασαν το όριο 512 MiB."
        )
    elif lang == "es":
        _err_sent = (
            f"Los errores aparecen en {_err_list} durante el establecimiento de streaming."
            if _err_scs
            else "Ningún escenario registró errores."
        )
        _peak_sent = (
            "Ninguna ejecución superó el límite de 512 MiB."
            if _peak_max <= 512
            else "Algunas ejecuciones superaron el límite de 512 MiB."
        )
    elif lang == "zh":
        _err_sent = (
            f"错误出现在 {_err_list} 流式连接建立过程中。"
            if _err_scs
            else "没有场景记录到错误。"
        )
        _peak_sent = (
            "没有一次运行超过 512 MiB 上限。"
            if _peak_max <= 512
            else "有些运行超过了 512 MiB 上限。"
        )
    elif lang == "ko":
        _err_sent = (
            f"오류는 {_err_list}의 스트리밍 연결 수립 과정에서 나타난다."
            if _err_scs
            else "어떤 시나리오도 오류를 기록하지 않았다."
        )
        _peak_sent = (
            "어떤 실행도 512 MiB 제한을 초과하지 않았다."
            if _peak_max <= 512
            else "일부 실행이 512 MiB 제한을 초과했다."
        )
    elif lang == "ja":
        _err_sent = (
            f"エラーは {_err_list} のストリーミング確立時に発生する。"
            if _err_scs
            else "エラーが記録されたシナリオはなかった。"
        )
        _peak_sent = (
            "512 MiB の制限を超えた実行はなかった。"
            if _peak_max <= 512
            else "一部の実行が 512 MiB の制限を超えた。"
        )
    else:
        _err_sent = (
            f"Ошибки всплывают в {_err_list} при установлении стриминга."
            if _err_scs
            else "Ни один сценарий не записал ошибок."
        )
        _peak_sent = (
            "Ни один прогон не пересёк лимит 512 MiB."
            if _peak_max <= 512
            else "Часть прогонов пересекла лимит 512 MiB."
        )
    obs.append(
        tr(
            lang,
            f"- {_err_sent} Таблицы и `../index.html` перечисляют ошибки и пиковую память по сценариям. {_peak_sent}",
            f"- {_err_sent} Tables and `../index.html` list errors and peak memory per scenario. {_peak_sent}",
            f"- {_err_sent} Οι πίνακες και το `../index.html` απαριθμούν σφάλματα και μέγιστη μνήμη ανά σενάριο. {_peak_sent}",
            f"- {_err_sent} 表格和 `../index.html` 按场景列出错误和峰值内存。{_peak_sent}",
            f"- {_err_sent} 표와 `../index.html`은 시나리오별 오류와 피크 메모리를 나열한다. {_peak_sent}",
            f"- {_err_sent}表と `../index.html` にはシナリオごとのエラーとピークメモリが記載されている。{_peak_sent}",
            f"- {_err_sent} Las tablas y `../index.html` enumeran errores y memoria pico por escenario. {_peak_sent}",
        )
    )
    if lang == "en":
        _argon_last = (
            "No run exceeded the 512 MiB limit."
            if _peak_max <= 512
            else "Some runs exceeded the 512 MiB limit."
        )
        argon_para = (
            "Eight slots and memory bandwidth cap Argon2 throughput. "
            "The table above lists RPS, p50, p99, peak memory, and post-load memory. "
            + _argon_last
        )
        argon_pat = r"Eight slots and memory bandwidth cap Argon2 throughput\..*?512 MiB limit\."
        deno_para = (
            "Deno creates its eight Web Workers (`hash_worker.ts`, WASM `hash-wasm`, bcrypt and Argon2id) on the first `/password` or `/argon2` call. "
            "An idle timer calls `gc()` between scenarios and releases idle workers. "
            "Deno runs with `--v8-flags=--expose-gc`. "
            "The release keeps the next KDF burst inside 512 MiB. "
            "The other scenarios run without the workers."
        )
        deno_pat = r"Deno creates its eight Web Workers.*?without the workers\."
    elif lang == "el":
        _argon_last = (
            "Καμία εκτέλεση δεν ξεπέρασε το όριο 512 MiB."
            if _peak_max <= 512
            else "Ορισμένες εκτελέσεις ξεπέρασαν το όριο 512 MiB."
        )
        argon_para = (
            "Οκτώ θέσεις και το εύρος ζώνης μνήμης περιορίζουν τη διεπερασματικότητα του Argon2. "
            "Ο πίνακας παραπάνω απαριθμεί RPS, p50, p99, μέγιστη μνήμη και μνήμη μετά το φορτίο. "
            + _argon_last
        )
        argon_pat = r"Οκτώ θέσεις και το εύρος ζώνης μνήμης περιορίζουν τη διεπερασματικότητα του Argon2\..*?όριο 512 MiB\."
        deno_para = (
            "Το Deno δημιουργεί τους οκτώ Web Workers του (`hash_worker.ts`, WASM `hash-wasm`, bcrypt και Argon2id) στην πρώτη κλήση `/password` ή `/argon2`. "
            "Ένας χρονομετρητής idle καλεί `gc()` μεταξύ σεναρίων και απελευθερώνει τους idle εργαζόμενους. "
            "Το Deno εκτελείται με `--v8-flags=--expose-gc`. "
            "Η απελευθέρωση κρατά το επόμενο ξέσπασμα KDF εντός 512 MiB. "
            "Τα υπόλοιπα σενάρια εκτελούνται χωρίς τους εργαζόμενους."
        )
        deno_pat = (
            r"Το Deno δημιουργεί τους οκτώ Web Workers του.*?χωρίς τους εργαζόμενους\."
        )
    elif lang == "es":
        _argon_last = (
            "Ninguna ejecución superó el límite de 512 MiB."
            if _peak_max <= 512
            else "Algunas ejecuciones superaron el límite de 512 MiB."
        )
        argon_para = (
            "Ocho ranuras y el ancho de banda de memoria limitan el rendimiento de Argon2. "
            "La tabla anterior enumera RPS, p50, p99, memoria pico y memoria tras la carga. "
            + _argon_last
        )
        argon_pat = r"Ocho ranuras y el ancho de banda de memoria limitan el rendimiento de Argon2\..*?límite de 512 MiB\."
        deno_para = (
            "Deno crea sus ocho Web Workers (`hash_worker.ts`, WASM `hash-wasm`, bcrypt y Argon2id) en la primera llamada `/password` o `/argon2`. "
            "Un temporizador de reposo llama a `gc()` entre escenarios y libera los workers en reposo. "
            "Deno se ejecuta con `--v8-flags=--expose-gc`. "
            "La liberación mantiene la siguiente ráfaga KDF dentro de 512 MiB. "
            "Los demás escenarios se ejecutan sin los workers."
        )
        deno_pat = r"Deno crea sus ocho Web Workers.*?sin los workers\."
    elif lang == "zh":
        _argon_last = (
            "没有一次运行超过 512 MiB 上限。"
            if _peak_max <= 512
            else "有些运行超过了 512 MiB 上限。"
        )
        argon_para = (
            "八个槽位和内存带宽限制了 Argon2 的吞吐量。"
            "上表列出 RPS、p50、p99、峰值内存和负载后内存。" + _argon_last
        )
        argon_pat = r"八个槽位和内存带宽限制了 Argon2 的吞吐量。.*?512 MiB 上限。"
        deno_para = (
            "Deno 在首次调用 `/password` 或 `/argon2` 时创建其八个 Web Worker (`hash_worker.ts`、WASM `hash-wasm`、bcrypt 和 Argon2id)。"
            "空闲计时器在场景之间调用 `gc()` 并释放空闲 Worker。"
            "Deno 使用 `--v8-flags=--expose-gc` 运行。"
            "释放能让下一次 KDF 峰值保持在 512 MiB 内。"
            "其他场景不使用这些 Worker 运行。"
        )
        deno_pat = r"Deno 在首次调用 `/password` 或 `/argon2` 时创建其八个 Web Worker.*?其他场景不使用这些 Worker 运行。"
    elif lang == "ko":
        _argon_last = (
            "어떤 실행도 512 MiB 제한을 초과하지 않았다."
            if _peak_max <= 512
            else "일부 실행이 512 MiB 제한을 초과했다."
        )
        argon_para = (
            "슬롯 여덟 개와 메모리 대역폭이 Argon2 처리량을 제한한다. "
            "위 표는 RPS, p50, p99, 피크 메모리, 로드 후 메모리를 나열한다. "
            + _argon_last
        )
        argon_pat = r"슬롯 여덟 개와 메모리 대역폭이 Argon2 처리량을 제한한다\..*?512 MiB 제한을.*?\."
        deno_para = (
            "Deno는 첫 `/password` 또는 `/argon2` 호출 시 Web Worker 여덟 개(`hash_worker.ts`, WASM `hash-wasm`, bcrypt 및 Argon2id)를 생성한다. "
            "유휴 타이머는 시나리오 사이에 `gc()`를 호출하고 유휴 워커를 해제한다. "
            "Deno는 `--v8-flags=--expose-gc`로 실행된다. "
            "해제는 다음 KDF 버스트를 512 MiB 안에 유지한다. "
            "다른 시나리오는 워커 없이 실행된다."
        )
        deno_pat = r"Deno는 첫 `/password` 또는 `/argon2` 호출 시 Web Worker 여덟 개.*?워커 없이 실행된다\."
    elif lang == "ja":
        _argon_last = (
            "512 MiB の制限を超えた実行はなかった。"
            if _peak_max <= 512
            else "一部の実行が 512 MiB の制限を超えた。"
        )
        argon_para = (
            "八つのスロットとメモリ帯域幅が Argon2 のスループットを制限する。"
            "上表には RPS、p50、p99、ピークメモリ、ロード後メモリが記載されている。"
            + _argon_last
        )
        argon_pat = r"八つのスロットとメモリ帯域幅が Argon2 のスループットを制限する。.*?512 MiB の制限を.*?。"
        deno_para = (
            "Denoは、最初の `/password` または `/argon2` 呼び出しで八つの Web Worker（`hash_worker.ts`、WASM `hash-wasm`、bcrypt および Argon2id）を作成する。"
            "アイドル タイマーはシナリオの間に `gc()` を呼び出し、アイドル状態のワーカーを解放する。"
            "Denoは `--v8-flags=--expose-gc` で実行される。"
            "解放により、次の KDF バーストは 512 MiB 以内に収まる。"
            "他のシナリオはワーカーなしで実行される。"
        )
        deno_pat = r"Denoは、最初の `/password` または `/argon2` 呼び出しで八つの Web Worker.*?ワーカーなしで実行される。"
    else:
        _argon_last = (
            "Ни один прогон не превысил лимит 512 MiB."
            if _peak_max <= 512
            else "Часть прогонов превысила лимит 512 MiB."
        )
        argon_para = (
            "Восемь слотов и пропускная способность памяти ограничивают throughput Argon2. "
            "Таблица выше перечисляет RPS, p50, p99, пиковую память и память после нагрузки. "
            + _argon_last
        )
        argon_pat = r"Восемь слотов и пропускная способность памяти ограничивают throughput Argon2\..*?лимит 512 MiB\."
        deno_para = (
            "Deno создаёт свои восемь Web Workers (`hash_worker.ts`, WASM `hash-wasm`, bcrypt и Argon2id) при первом вызове `/password` или `/argon2`. "
            "Idle таймер вызывает `gc()` между сценариями и освобождает простаивающие воркеры. "
            "Deno работает с `--v8-flags=--expose-gc`. "
            "Освобождение укладывает следующий всплеск KDF в 512 MiB. "
            "Остальные сценарии работают без воркеров."
        )
        deno_pat = r"Deno создаёт свои восемь Web Workers.*?без воркеров\."
    s, _n = re.subn(argon_pat, lambda _m: argon_para, s, count=1, flags=re.S)
    assert _n == 1, f"Argon paragraph not matched ({lang})"
    s, _n = re.subn(deno_pat, lambda _m: deno_para, s, count=1, flags=re.S)
    assert _n == 1, f"Deno paragraph not matched ({lang})"
    obs_block = cfg["obs_heading"] + "\n\n" + "\n".join(obs) + "\n"
    a = s.index(cfg["obs_heading"])
    bnd = s.index(cfg["next_heading"])
    s = s[:a] + obs_block + "\n" + s[bnd:]
    p.write_text(s)


for _lang in ("ru", "en", "el", "es", "zh", "ko", "ja"):
    sync(_lang)
print("realworld README synced (ru + en + el + es + zh + ko + ja)")
