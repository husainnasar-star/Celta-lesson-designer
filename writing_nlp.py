"""Writing analyser for the IELTS Writing tool.

It is built on reading_nlp: every sentence gets the same sentences, chunks, phrases, clauses and
linking words as in the Reading tool (so the same colour views work), plus what a writing teacher
needs:
  - for every word: its lemma ("lem") and fine tag ("tag")
  - suggested language mistakes found with simple rules a teacher can explain
  - the key words of the task question

Output (JSON-ready):
{ "paras": [ { "sents": [ { ...reading_nlp sentence..., "tokens": [{"t","ws","pos","tag","lem"}] } ] } ],
  "issues": [ {"pi":0,"si":1,"s":3,"e":4,"cat":"Grammar","msg":"...","fix":"need","rule":"sva"} ],
  "task": {"keywords": ["university","student","subject"]},
  "engine": "spacy en_core_web_sm" }
Token indices s..e-1 are inside the sentence, like everywhere else in reading_nlp.
"""
import re

import reading_nlp as rn

# ---------- word lists (small and explainable on purpose) ----------
NOT_PLURAL = {"news", "mathematics", "physics", "economics", "politics", "series", "species", "means", "athletics",
              "ethics", "statistics", "headquarters", "crossroads"}
UNCOUNTABLE_PLURAL = {"informations": "information", "advices": "advice", "knowledges": "knowledge",
                      "equipments": "equipment", "furnitures": "furniture", "homeworks": "homework",
                      "evidences": "evidence", "luggages": "luggage", "baggages": "baggage", "feedbacks": "feedback",
                      "traffics": "traffic", "pollutions": "pollution", "machineries": "machinery",
                      "sceneries": "scenery", "softwares": "software", "vocabularies": "vocabulary"}
CONSONANT_SOUND = ("uni", "use", "usu", "uti", "ura", "euro", "eu", "one", "once", "ubiq", "ufo", "ukr", "uga", "uro")
VOWEL_SOUND = ("hour", "honest", "honour", "honor", "heir", "herb")
CONTRACTIONS = {"n't": "not", "'re": "are", "'ve": "have", "'ll": "will", "'m": "am", "'d": "would"}
FULL_NEG = {"ca": "can", "wo": "will", "sha": "shall"}
INFORMAL = {
    "kids": ("children", "Formal writing: use ‘children’."),
    "kid": ("child", "Formal writing: use ‘child’."),
    "stuff": ("", "Too informal for IELTS: name the things (items, products, materials…)."),
    "gonna": ("going to", "Too informal: write ‘going to’."),
    "wanna": ("want to", "Too informal: write ‘want to’."),
    "guys": ("people", "Too informal: use ‘people’."),
    "ok": ("acceptable", "Too informal for an essay."),
    "okay": ("acceptable", "Too informal for an essay."),
    "totally": ("completely", "Informal: ‘completely’ or ‘entirely’ sound more academic."),
}
PHRASES = [  # (lower-case words, fix, message, category)
    (("despite", "of"), "despite", "‘Despite’ has no ‘of’: despite the cost.", "Grammar"),
    (("in", "the", "other", "hand"), "on the other hand", "The phrase is ‘on the other hand’.", "Vocabulary"),
    (("discuss", "about"), "discuss", "‘Discuss’ has no ‘about’: discuss the problem.", "Grammar"),
    (("discussed", "about"), "discussed", "‘Discuss’ has no ‘about’.", "Grammar"),
    (("emphasize", "on"), "emphasize", "‘Emphasize’ has no ‘on’.", "Grammar"),
    (("emphasise", "on"), "emphasise", "‘Emphasise’ has no ‘on’.", "Grammar"),
    (("according", "to", "me"), "in my opinion", "Say ‘in my opinion’, not ‘according to me’.", "Vocabulary"),
    (("in", "nowadays"), "nowadays", "‘Nowadays’ has no ‘in’.", "Grammar"),
    (("more", "better"), "better", "‘Better’ is already a comparative.", "Grammar"),
    (("more", "easier"), "easier", "‘Easier’ is already a comparative.", "Grammar"),
    (("more", "bigger"), "bigger", "‘Bigger’ is already a comparative.", "Grammar"),
    (("more", "cheaper"), "cheaper", "‘Cheaper’ is already a comparative.", "Grammar"),
    (("most", "biggest"), "biggest", "‘Biggest’ is already a superlative.", "Grammar"),
    (("a", "lot", "of"), "many / a great deal of", "‘A lot of’ is informal. Use ‘many’, ‘much’ or ‘a great deal of’.", "Style"),
    (("lots", "of"), "many / a large number of", "‘Lots of’ is informal.", "Style"),
    (("each", "and", "every"), "every", "Too wordy: ‘every’ is enough.", "Style"),
    (("as", "a", "conclusion"), "in conclusion", "The phrase is ‘in conclusion’.", "Vocabulary"),
    (("on", "my", "opinion"), "in my opinion", "The phrase is ‘in my opinion’.", "Vocabulary"),
    (("in", "my", "point", "of", "view"), "from my point of view", "The phrase is ‘from my point of view’.", "Vocabulary"),
    (("the", "most", "of", "people"), "most people", "Say ‘most people’.", "Grammar"),
    (("people", "who", "lives"), "people who live", "‘People’ is plural: people who live.", "Grammar"),
    (("make", "a", "research"), "do research", "We ‘do research’ (research is uncountable).", "Vocabulary"),
]
INTRO_LINKERS = [  # sentence starters that need a comma after them
    ("however",), ("moreover",), ("furthermore",), ("therefore",), ("nevertheless",), ("consequently",),
    ("in", "addition"), ("for", "example"), ("for", "instance"), ("on", "the", "other", "hand"),
    ("on", "the", "one", "hand"), ("in", "conclusion"), ("to", "conclude"), ("to", "sum", "up"), ("as", "a", "result"),
    ("firstly",), ("secondly",), ("thirdly",), ("finally",), ("in", "contrast"), ("in", "my", "opinion"),
    ("additionally",), ("overall",), ("meanwhile",), ("nowadays",), ("in", "summary"), ("to", "begin", "with"),
]
TASK_STOP = {"people", "some", "other", "others", "think", "believe", "discuss", "view", "views", "opinion", "agree",
             "disagree", "extent", "give", "own", "example", "examples", "reason", "reasons", "include", "relevant",
             "experience", "knowledge", "essay", "write", "word", "words", "least", "answer", "question", "way",
             "thing", "many", "much", "more", "most", "both", "do", "be", "have", "what", "which", "should", "would",
             "can", "could", "will", "make", "consider", "case", "argue", "claim", "say", "feel", "certain", "main"}


# ---------- small helpers ----------
def third_person(verb, lemma):
    """runs, studies, watches, is, has, does"""
    low = verb.lower()
    if low in ("are", "be"):
        return "is"
    if low == "were":
        return "was"
    if low in ("have",):
        return "has"
    if low == "do":
        return "does"
    w = lemma or low
    if re.search(r"(s|sh|ch|x|z|o)$", w):
        return w + "es"
    if re.search(r"[^aeiou]y$", w):
        return w[:-1] + "ies"
    return w + "s"


def plural_verb(verb, lemma):
    low = verb.lower()
    if low == "is":
        return "are"
    if low == "was":
        return "were"
    if low == "has":
        return "have"
    if low == "does":
        return "do"
    return lemma or low


def keep_case(src, fix):
    if fix and src[:1].isupper():
        return fix[:1].upper() + fix[1:]
    return fix


def word_after_article(t):
    """the word that decides a/an (skip punctuation and quotes)."""
    return t.text


def analyze_issues(toks, pi, si):
    """Suggested mistakes for one sentence. toks: spaCy tokens of the sentence."""
    base = toks[0].i
    n = len(toks)
    rel = lambda t: t.i - base
    inside = lambda t: 0 <= t.i - base < n
    low = [t.text.lower() for t in toks]
    out = []
    taken = set()

    def add(s, e, cat, msg, fix, rule):
        span = set(range(s, e))
        if span & taken:
            return
        taken.update(span)
        out.append({"pi": pi, "si": si, "s": s, "e": e, "cat": cat, "msg": msg, "fix": fix, "rule": rule})

    # 1. phrases that are always wrong
    for words, fix, msg, cat in PHRASES:
        L = len(words)
        for k in range(n - L + 1):
            if tuple(low[k:k + L]) == words:
                add(k, k + L, cat, msg, keep_case(toks[k].text, fix), "phrase")

    for k, t in enumerate(toks):
        w = low[k]
        # 2. subject-verb agreement
        if t.dep_ in ("nsubj", "nsubjpass") and inside(t.head):
            v = t.head
            has_conj = any(c.dep_ == "conj" for c in t.children)
            aux3 = [c for c in v.children if c.dep_ in ("aux", "auxpass") and inside(c)]
            target = aux3[0] if aux3 and aux3[0].tag_ in ("VBZ", "VBP") else v
            if any(c.dep_ == "det" and c.text.lower() in ("each", "every") for c in t.children):
                pass
            elif t.tag_ in ("NNS", "NNPS") and w not in NOT_PLURAL and target.tag_ == "VBZ" or (has_conj and target.tag_ == "VBZ" and t.tag_ in ("NN", "NNP", "NNS")):
                add(rel(target), rel(target) + 1, "Grammar",
                    f"The subject ‘{t.text}’ is plural, so the verb is ‘{plural_verb(target.text, target.lemma_)}’.",
                    plural_verb(target.text, target.lemma_), "sva")
            elif (t.tag_ in ("NN", "NNP") or w in ("he", "she", "it", "this", "that", "everyone", "everybody", "nobody",
                                                  "somebody", "someone", "each", "everything", "nothing")) \
                    and not has_conj and target.tag_ == "VBP" and w not in ("i", "you", "we", "they") \
                    and not any(c.dep_ == "aux" and c.tag_ == "MD" for c in v.children):
                fix = third_person(target.text, target.lemma_)
                add(rel(target), rel(target) + 1, "Grammar",
                    f"‘{t.text}’ is singular, so the verb is ‘{fix}’.", fix, "sva")
            elif t.tag_ in ("NNS", "NNPS") and w not in NOT_PLURAL and target.text.lower() == "was":
                add(rel(target), rel(target) + 1, "Grammar", f"‘{t.text}’ is plural: use ‘were’.", "were", "sva")
        # there is + plural noun
        if t.dep_ == "expl" and w == "there" and inside(t.head) and t.head.text.lower() in ("is", "was"):
            v = t.head
            att = [c for c in v.children if c.dep_ in ("attr", "nsubj") and c.tag_ == "NNS" and c.text.lower() not in NOT_PLURAL]
            if att:
                fix = "are" if v.text.lower() == "is" else "were"
                add(rel(v), rel(v) + 1, "Grammar", f"‘{att[0].text}’ is plural: there {fix}…", fix, "sva")
        # 3. this/that/these/those/a/much/less + noun number
        if t.dep_ == "det" and inside(t.head) and t.head.pos_ == "NOUN":
            nn = t.head
            if w in ("this", "that") and nn.tag_ == "NNS" and nn.text.lower() not in NOT_PLURAL:
                fix = "these" if w == "this" else "those"
                add(k, k + 1, "Grammar", f"‘{nn.text}’ is plural, so use ‘{fix}’.", keep_case(t.text, fix), "det")
            elif w in ("these", "those") and nn.tag_ == "NN":
                fix = "this" if w == "these" else "that"
                add(k, k + 1, "Grammar", f"‘{nn.text}’ is singular, so use ‘{fix}’.", keep_case(t.text, fix), "det")
            elif w in ("a", "an") and nn.tag_ == "NNS" and rel(nn) == k + 1:
                add(k, k + 1, "Grammar", f"‘{nn.text}’ is plural: remove ‘{t.text}’.", "", "det")
            elif w in ("every", "each") and nn.tag_ == "NNS" and nn.text.lower() not in NOT_PLURAL:
                add(rel(nn), rel(nn) + 1, "Grammar", f"After ‘{t.text}’ the noun is singular: {nn.lemma_}.", nn.lemma_, "det")
        if t.dep_ == "amod" and w in ("much", "less") and inside(t.head) and t.head.tag_ == "NNS":
            fix = "many" if w == "much" else "fewer"
            add(k, k + 1, "Grammar", f"‘{t.head.text}’ can be counted, so use ‘{fix}’.", keep_case(t.text, fix), "det")
        # 4. uncountable nouns in the plural, "peoples"
        if w in UNCOUNTABLE_PLURAL:
            add(k, k + 1, "Grammar", f"‘{UNCOUNTABLE_PLURAL[w]}’ has no plural.", keep_case(t.text, UNCOUNTABLE_PLURAL[w]), "uncount")
        elif w == "peoples" and not (k > 0 and low[k - 1] == "the" and k + 1 < n and low[k + 1] == "of"):
            add(k, k + 1, "Grammar", "‘People’ is already plural.", keep_case(t.text, "people"), "uncount")
        # 5. a / an
        if w in ("a", "an") and k + 1 < n and toks[k + 1].text[:1].isalpha() and not toks[k + 1].text.isupper() \
                and low[k + 1] not in ("a", "an"):
            nx = low[k + 1]
            vowel = nx[0] in "aeiou" and not nx.startswith(CONSONANT_SOUND) or nx.startswith(VOWEL_SOUND)
            if w == "a" and vowel:
                add(k, k + 1, "Grammar", f"Before a vowel sound use ‘an’: an {toks[k + 1].text}.", keep_case(t.text, "an"), "a-an")
            elif w == "an" and not vowel:
                add(k, k + 1, "Grammar", f"Before a consonant sound use ‘a’: a {toks[k + 1].text}.", keep_case(t.text, "a"), "a-an")
        # 6. there / their, its / it's
        if w == "there" and t.dep_ != "expl" and k + 1 < n:
            nx = toks[k + 1]
            after_prep = k > 0 and (toks[k - 1].pos_ in ("ADP", "VERB") or low[k - 1] in ("and", "of"))
            if after_prep and (nx.pos_ in ("NOUN",) or (nx.pos_ == "ADJ" and k + 2 < n and toks[k + 2].pos_ == "NOUN")):
                add(k, k + 1, "Spelling", "For ‘belonging to them’ write ‘their’.", keep_case(t.text, "their"), "their")
        if w == "their" and k + 1 < n and toks[k + 1].pos_ in ("AUX", "VERB") and toks[k + 1].tag_ in ("VBZ", "VBP", "VBD", "MD"):
            add(k, k + 1, "Spelling", "To say something exists, write ‘there’ (there are…).", keep_case(t.text, "there"), "their")
        if w == "it" and k + 1 < n and low[k + 1] == "'s" and k + 2 < n and low[k + 2] == "own":
            add(k, k + 2, "Spelling", "Possessive ‘its’ has no apostrophe.", keep_case(t.text, "its"), "its")
        # 7. contractions
        if w in CONTRACTIONS or (w == "'s" and k > 0 and toks[k - 1].pos_ == "PRON" and t.pos_ in ("AUX", "VERB")):
            if k > 0 and not toks[k - 1].whitespace_:
                prev = toks[k - 1].text
                full = CONTRACTIONS.get(w, "is")
                head = FULL_NEG.get(prev.lower(), prev)
                fix = (head + "not" if prev.lower() == "ca" and w == "n't" else head + " " + full)
                add(k - 1, k + 1, "Style", "IELTS essays are formal: write the full form.", keep_case(prev, fix), "contraction")
        # 8. informal words
        if w in INFORMAL:
            fix, msg = INFORMAL[w]
            add(k, k + 1, "Style", msg, keep_case(t.text, fix), "informal")
        if w == "really" and t.pos_ == "ADV" and inside(t.head) and t.head.pos_ == "ADJ":
            add(k, k + 1, "Style", "‘Really’ is spoken English. Use ‘extremely’ or ‘highly’, or a stronger adjective.", keep_case(t.text, "extremely"), "informal")
        if w == "pretty" and t.pos_ == "ADV":
            add(k, k + 1, "Style", "‘Pretty’ (= quite) is informal. Use ‘fairly’ or ‘quite’.", keep_case(t.text, "fairly"), "informal")
        # 9. lower-case i
        if t.text == "i" and t.pos_ == "PRON":
            add(k, k + 1, "Spelling", "‘I’ is always a capital letter.", "I", "capital")
        # 10. the same word twice
        if k > 0 and w == low[k - 1] and t.is_alpha and w not in ("that", "had", "is"):
            add(k, k + 1, "Spelling", "The same word is written twice.", "", "double")

    # 11. capital letter at the start
    first = next((k for k, t in enumerate(toks) if t.is_alpha), None)
    if first is not None and toks[first].text[:1].islower():
        add(first, first + 1, "Spelling", "A sentence starts with a capital letter.",
            toks[first].text[:1].upper() + toks[first].text[1:], "capital")
    # 12. comma after a linking phrase at the start
    for words in INTRO_LINKERS:
        L = len(words)
        if tuple(low[:L]) == words and L < n and low[L] not in (",", ";", ":", "."):
            if words == ("nowadays",) or words == ("finally",) or words == ("overall",) or words == ("therefore",):
                if toks[L].pos_ in ("VERB", "AUX"):
                    break
            add(L - 1, L, "Punctuation", f"Put a comma after ‘{' '.join(toks[j].text for j in range(L))}’ at the start of a sentence.",
                toks[L - 1].text + ",", "comma")
            break
    # 13. comma splice: two full sentences joined by a comma only
    for k, t in enumerate(toks):
        if t.dep_ == "conj" and t.pos_ in ("VERB", "AUX") and inside(t.head) and t.head.dep_ == "ROOT" \
                and any(c.dep_ in ("nsubj", "nsubjpass", "expl") for c in t.children):
            left = min(x.i for x in t.subtree) - base
            between = toks[rel(t.head) + 1:left] if left > rel(t.head) else []
            if any(x.text == "," for x in toks[max(0, left - 1):left]) and not any(x.dep_ == "cc" for x in toks[rel(t.head):left]):
                add(left - 1, left, "Punctuation",
                    "Two full sentences joined only by a comma. Use a full stop, a semicolon or a linking word (and, but, so).",
                    ";", "splice")
    for k, t in enumerate(toks):
        if t.dep_ == "ccomp" and t.pos_ in ("VERB", "AUX") and inside(t.head) and t.head.dep_ == "ROOT" and t.i < t.head.i \
                and t.head.lemma_.lower() not in ("think", "believe", "say", "feel", "know", "suppose", "guess", "agree", "argue", "hope", "seem", "admit") \
                and any(c.dep_ in ("nsubj", "nsubjpass", "expl") for c in t.children) \
                and not any(c.dep_ == "mark" for c in t.children):
            end = max(x.i for x in t.subtree) - base
            subj = [c for c in t.head.children if c.dep_ in ("nsubj", "nsubjpass", "expl") and c.i > t.i]
            if subj and end + 1 < n and toks[end + 1].text == ",":
                add(end + 1, end + 2, "Punctuation",
                    "Two full sentences joined only by a comma. Use a full stop, a semicolon or a linking word (and, but, so).",
                    ";", "splice")
    # 14. half a sentence (fragment)
    root = next((t for t in toks if t.dep_ == "ROOT"), None)
    words = sum(1 for t in toks if t.is_alpha)
    if root is not None and words >= 3:
        mark = [c for c in root.children if c.dep_ == "mark" and c.text.lower() in
                ("because", "although", "though", "while", "whereas", "if", "when", "since", "unless")]
        no_verb = not any(t.pos_ in ("VERB", "AUX") for t in toks)
        if mark or no_verb:
            e = n
            while e > 0 and toks[e - 1].pos_ == "PUNCT":
                e -= 1
            if True:
                out.append({"pi": pi, "si": si, "s": 0, "e": e, "cat": "Grammar",
                            "msg": "This is only half a sentence. Join it to the sentence before or after it.",
                            "fix": "", "rule": "fragment"})
    # 15. very long sentence
    if words > 45:
        out.append({"pi": pi, "si": si, "s": 0, "e": n, "cat": "Style",
                    "msg": f"A very long sentence ({words} words). Split it into two so the reader can follow.",
                    "fix": "", "rule": "long"})
    return out


def task_keywords(task):
    if not task.strip():
        return []
    doc = rn.nlp()(task)
    seen, out = set(), []
    for t in doc:
        lem = t.lemma_.lower()
        if t.pos_ in ("NOUN", "PROPN", "VERB", "ADJ") and t.is_alpha and len(lem) > 2 and lem not in TASK_STOP and not t.is_stop:
            if lem not in seen:
                seen.add(lem)
                out.append(lem)
    return out


def analyze(text, task=""):
    """Sentences, phrases, clauses, links (shared with reading) + lemmas, tags and suggested mistakes."""
    paras, issues = [], []
    for pi, p in enumerate(rn.split_paragraphs(text)):
        doc = rn.nlp()(p)
        sents = []
        for si, s in enumerate(doc.sents):
            toks = list(s)
            a = rn.analyze_sentence(toks)
            for tok, t in zip(a["tokens"], toks):
                tok["lem"] = t.lemma_.lower()
                tok["tag"] = t.tag_
            sents.append(a)
            issues.extend(analyze_issues(toks, pi, si))
        paras.append({"sents": sents})
    return {"paras": paras, "issues": issues, "task": {"keywords": task_keywords(task)},
            "engine": "spacy en_core_web_sm"}
