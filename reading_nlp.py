"""Reading analyser: turns a passage into sentences, word types, phrases, clauses, linkers
and reading chunks (sense groups) for the Reading Lesson tool.

It works on any parse that looks like spaCy's (token.i, .text, .whitespace_, .pos_, .tag_,
.dep_, .head, .children, .left_edge, .right_edge, .lemma_). With spaCy installed it uses
en_core_web_sm. The same code is tested on hand-made parses (see tests in test_reading.py).

Output (JSON-ready):
{ "paras": [ { "sents": [ {
    "tokens":  [ {"t": "My", "ws": " ", "pos": "PRON"}, ... ],
    "chunks":  [0, 6, 9],                       # token index where each reading chunk starts
    "phrases": [ {"s":0,"e":2,"type":"NP"}, ... ],   # s..e-1 token indices, non-crossing
    "clauses": [ {"s":6,"e":14,"type":"coord","link":6}, ... ],
    "links":   [ {"i":6,"role":"add"}, ... ]     # linking words and what they show
} ] } ] }
"""
import re

NP_DEPS = {"nsubj", "nsubjpass", "dobj", "obj", "iobj", "pobj", "attr", "appos", "dative", "oprd",
           "npadvmod", "ROOT", "conj", "csubj", "obl", "nmod"}
ROLE = {
    "and": "add", "also": "add", "too": "add", "as well": "add",
    "but": "contrast", "yet": "contrast", "although": "contrast", "though": "contrast", "however": "contrast", "while": "time",
    "whereas": "contrast",
    "or": "choice", "nor": "choice",
    "so": "result", "therefore": "result",
    "because": "reason", "since": "reason", "as": "reason",
    "when": "time", "before": "time", "after": "time", "until": "time", "till": "time", "once": "time",
    "whenever": "time", "then": "sequence", "first": "sequence", "firstly": "sequence", "next": "sequence",
    "finally": "sequence", "later": "sequence", "afterwards": "sequence",
    "if": "condition", "unless": "condition",
    "who": "relative", "which": "relative", "that": "relative", "whose": "relative", "whom": "relative", "where": "relative",
}
DISCOURSE = {"then", "first", "firstly", "next", "finally", "later", "afterwards", "however", "also", "so", "therefore",
             "secondly", "lastly", "meanwhile", "suddenly", "anyway", "besides"}
FINITE = {"VBD", "VBZ", "VBP", "MD"}


def word_starts(tokens):
    """indices of tokens that start a new written word (clitics like 's, n't join the word before)."""
    out = set()
    for k, t in enumerate(tokens):
        if t.pos_ == "PUNCT":
            continue
        if k == 0 or tokens[k - 1].whitespace_ or tokens[k - 1].pos_ == "PUNCT":
            out.add(k)
    return out


def analyze_sentence(toks):
    """toks: list of spaCy-like tokens of ONE sentence (their .i may be document indices)."""
    base = toks[0].i
    n = len(toks)
    rel = lambda t: t.i - base
    inside = lambda t: 0 <= t.i - base < n
    low = [t.text.lower() for t in toks]
    starts = word_starts(toks)

    def words_between(a, b):  # number of written words in tokens a..b-1
        return sum(1 for k in range(a, b) if k in starts)

    # ---------- phrases ----------
    phrases = []
    np_span = {}  # head token rel index -> (s, e)
    for t in toks:
        if t.pos_ in ("NOUN", "PROPN", "PRON", "NUM") and t.dep_ in NP_DEPS and t.dep_ != "conj" or (
                t.dep_ == "conj" and t.pos_ in ("NOUN", "PROPN", "PRON") and t.head.pos_ in ("NOUN", "PROPN", "PRON")):
            if t.pos_ == "PRON" and t.dep_ == "expl":
                continue
            s = rel(t)
            for c in t.lefts:  # left modifiers: det, amod, compound, poss, nummod, advmod of those
                if inside(c) and c.dep_ not in ("punct", "cc", "prep", "relcl", "acl", "nsubj", "aux"):
                    s = min(s, rel(c.left_edge) if inside(c.left_edge) else rel(c))
            e = rel(t) + 1
            # keep particles like the 's of "Talia's"
            for c in t.rights:
                if c.dep_ == "case" and inside(c):
                    e = max(e, rel(c) + 1)
            np_span[rel(t)] = (s, e)
            phrases.append({"s": s, "e": e, "type": "NP"})
    for t in toks:  # prepositional phrases
        if t.pos_ == "ADP" and t.dep_ in ("prep", "agent", "dative"):
            objs = [c for c in t.children if c.dep_ in ("pobj", "pcomp") and inside(c)]
            if not objs:
                continue
            o = objs[0]
            e = np_span.get(rel(o), (0, rel(o) + 1))[1] if o.dep_ == "pobj" else rel(o.right_edge) + 1
            phrases.append({"s": rel(t), "e": max(e, rel(o) + 1), "type": "PP"})
    for t in toks:  # verb groups
        if t.pos_ in ("VERB", "AUX") and t.dep_ not in ("aux", "auxpass", "neg"):
            mem = [rel(t)] + [rel(c) for c in t.children if inside(c) and (c.dep_ in ("aux", "auxpass", "neg", "prt"))]
            mem.sort()
            run = [mem[0]]
            for m in mem[1:]:
                if m == run[-1] + 1:
                    run.append(m)
                else:
                    if rel(t) in run:
                        break
                    run = [m]
            if rel(t) not in run:
                run = [rel(t)]
            phrases.append({"s": run[0], "e": run[-1] + 1, "type": "VP"})
    for t in toks:  # adjective phrases
        if t.pos_ == "ADJ" and t.dep_ in ("acomp", "oprd", "attr", "ROOT", "conj"):
            s = rel(t)
            for c in t.lefts:
                if inside(c) and c.dep_ in ("advmod", "npadvmod"):
                    s = min(s, rel(c))
            phrases.append({"s": s, "e": rel(t) + 1, "type": "ADJP"})
    for t in toks:  # adverbs that tell how / when / where
        if t.pos_ == "ADV" and t.dep_ in ("advmod", "npadvmod") and t.head.pos_ in ("VERB", "AUX") and t.tag_ != "WRB" \
                and t.text.lower() not in ("not", "n't"):
            s = rel(t)
            for c in t.lefts:
                if inside(c) and c.dep_ == "advmod":
                    s = min(s, rel(c))
            phrases.append({"s": s, "e": rel(t) + 1, "type": "ADVP"})
    phrases = non_crossing(phrases)

    # ---------- clauses ----------
    clauses, links = [], []
    link_at = {}

    def add_link(k, role):
        if k not in link_at:
            link_at[k] = role
            links.append({"i": k, "role": role})

    for t in toks:
        if not (t.pos_ in ("VERB", "AUX") and inside(t)):
            continue
        d = t.dep_
        sub = [x for x in t.subtree if inside(x)]
        if not sub:
            continue
        s, e = rel(sub[0]), rel(sub[-1]) + 1
        while e > s and toks[e - 1].pos_ == "PUNCT":
            e -= 1
        finite = t.tag_ in FINITE or any(c.dep_ in ("aux", "auxpass") and c.tag_ in FINITE for c in t.children)
        if d == "advcl":
            mk = [c for c in t.children if inside(c) and (c.dep_ == "mark" or (c.dep_ == "advmod" and c.tag_ == "WRB"))]
            word = " ".join(c.text.lower() for c in mk) if mk else ""
            role = ROLE.get(word, ROLE.get(mk[0].text.lower(), "time") if mk else "time")
            if word in ("so that", "in order"):
                role = "purpose"
            if mk:
                add_link(rel(mk[0]), role)
            clauses.append({"s": s, "e": e, "type": role, "link": rel(mk[0]) if mk else None})
        elif d == "relcl":
            w = [x for x in sub if x.tag_ in ("WDT", "WP", "WP$", "WRB")]
            if w:
                add_link(rel(w[0]), "relative")
            clauses.append({"s": s, "e": e, "type": "relative", "link": rel(w[0]) if w else None})
        elif d in ("ccomp", "csubj") and finite:
            mk = [c for c in t.children if inside(c) and c.dep_ == "mark"]
            if mk:
                add_link(rel(mk[0]), "that")
            clauses.append({"s": s, "e": e, "type": "that", "link": rel(mk[0]) if mk else None})
        elif d == "conj" and t.head.pos_ in ("VERB", "AUX"):
            cc = sorted([c for c in t.head.children if c.dep_ in ("cc", "preconj") and inside(c) and c.i < sub[0].i], key=lambda c: c.i)
            k = rel(cc[-1]) if cc else None
            if k is not None:
                add_link(k, ROLE.get(low[k], "add"))
                s = min(s, k)
            clauses.append({"s": s, "e": e, "type": "coord", "link": k})
    # linking words that are not clause markers: and/but between words, then/first at the start
    for k, t in enumerate(toks):
        w = low[k]
        if t.dep_ == "cc" and k not in link_at:
            add_link(k, ROLE.get(w, "add"))
        elif t.pos_ == "SCONJ" and k not in link_at:
            add_link(k, ROLE.get(w, "time"))
        elif w in DISCOURSE and t.pos_ in ("ADV", "CCONJ") and (k == 0 or toks[k - 1].pos_ == "PUNCT") and k not in link_at:
            add_link(k, ROLE.get(w, "sequence"))
    links.sort(key=lambda x: x["i"])
    clauses = non_crossing(clauses)

    # ---------- reading chunks (sense groups) ----------
    B = {0}
    nwords = words_between(0, n)
    for k, t in enumerate(toks):  # after commas, semicolons, dashes ...
        if t.pos_ == "PUNCT" and t.text in (",", ";", ":", "–", "—", "-", "(") and k + 1 < n and toks[k + 1].pos_ != "PUNCT":
            nx = toks[k + 1]
            in_list = (nx.dep_ == "conj" and nx.head.pos_ in ("NOUN", "PROPN", "ADJ")) or \
                      (nx.dep_ == "cc" and nx.head.pos_ in ("NOUN", "PROPN", "ADJ"))
            if not in_list:
                B.add(k + 1)
    for c in clauses:  # every clause (with its linking word) starts a chunk
        if c["s"] > 0:
            B.add(c["s"])
    for t in toks:  # prepositional phrases that add "where / when / how / why"
        if t.pos_ == "ADP" and t.dep_ == "prep":
            k = rel(t)
            prev = max(b for b in B if b <= k)
            pp = next((p for p in phrases if p["type"] == "PP" and p["s"] == k), None)
            if not pp:
                continue
            before, inpp = words_between(prev, k), words_between(k, pp["e"])
            to_verb = t.head.pos_ in ("VERB", "AUX")
            total = words_between(prev, max([b for b in B if b > k] + [n]))
            if before >= 3 and inpp >= 2 and (to_verb or total >= 7):
                B.add(k)
    subj = [t for t in toks if t.dep_ in ("nsubj", "nsubjpass") and t.head.dep_ == "ROOT"]
    if subj:  # long subject: "The teachers at my old school | were ..."
        sb = subj[0]
        ss, se = rel(sb.left_edge), rel(sb.right_edge) + 1
        if ss == 0 and words_between(ss, se) >= 4 and se < n:
            B.add(se)
    chunks = sorted(B)

    # clean up: no one-word chunks (except linking words like "First,"), no chunk longer than 9 words
    def real(a, b):
        return words_between(a, b)
    changed = True
    while changed:
        changed = False
        for j, a in enumerate(chunks):
            b = chunks[j + 1] if j + 1 < len(chunks) else n
            if real(a, b) == 1 and len(chunks) > 1:
                first = next(k for k in range(a, b) if k in starts)
                if low[first] in DISCOURSE or low[first] in ("first", "then", "finally", "however"):
                    continue
                if j == 0:
                    chunks.pop(1)
                else:
                    chunks.pop(j)
                changed = True
                break
    out = []
    for j, a in enumerate(chunks):
        b = chunks[j + 1] if j + 1 < len(chunks) else n
        out.append(a)
        if real(a, b) > 9:  # split long chunks at a phrase start near the middle
            cand = sorted({p["s"] for p in phrases if a + 2 < p["s"] < b - 1 and p["type"] in ("PP", "NP", "VP")},
                          key=lambda k: abs(real(a, k) - real(k, b)))
            if cand:
                out.append(cand[0])
    chunks = sorted(set(out))

    return {
        "tokens": [{"t": t.text, "ws": t.whitespace_, "pos": pos_of(t)} for t in toks],
        "chunks": chunks, "phrases": phrases, "clauses": clauses, "links": links,
    }


def pos_of(t):
    p = t.pos_
    if p == "PART" and t.text.lower() in ("not", "n't"):
        return "ADV"
    if p == "PART" and t.tag_ == "POS":
        return "PART"
    if p == "PROPN":
        return "PROPN"
    return p


def non_crossing(spans):
    """drop spans that cross another one (keep the longer); remove duplicates."""
    spans = [dict(x) for x in spans if x["e"] > x["s"]]
    uniq = {}
    for x in spans:
        uniq.setdefault((x["s"], x["e"], x["type"]), x)
    spans = sorted(uniq.values(), key=lambda x: (-(x["e"] - x["s"]), x["s"]))
    keep = []
    for x in spans:
        if any(x["s"] < k["s"] < x["e"] < k["e"] or k["s"] < x["s"] < k["e"] < x["e"] for k in keep):
            continue
        keep.append(x)
    return sorted(keep, key=lambda x: (x["s"], -x["e"]))


def split_paragraphs(text):
    text = text.replace("\r\n", "\n").strip()
    return [re.sub(r"\s*\n\s*", " ", p).strip() for p in re.split(r"\n\s*\n", text) if p.strip()]


_NLP = None


def nlp():
    """The spaCy pipeline, loaded once and shared by the reading and writing tools."""
    global _NLP
    if _NLP is None:
        import spacy
        _NLP = spacy.load("en_core_web_sm")
    return _NLP


def analyze(text):
    """Real analysis with spaCy (installed by Start.bat)."""
    paras = []
    for p in split_paragraphs(text):
        doc = nlp()(p)
        paras.append({"sents": [analyze_sentence(list(s)) for s in doc.sents]})
    return {"paras": paras, "engine": "spacy en_core_web_sm"}
