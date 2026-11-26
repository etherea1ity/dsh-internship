"""Prepare fixed public and controlled benchmark inputs in .local/."""
from hashlib import sha256
import json
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / ".local"
LONG_REV = "5e628be450b7e67fb7ae6e201bd6d8f7056f7672"
LONG_URL = f"https://huggingface.co/datasets/zai-org/LongBench/resolve/{LONG_REV}/data.zip"
RESEARCH_REV = "f2735b5c3636759c22f9e936c0232de8bf545b67"
RESEARCH_URL = f"https://raw.githubusercontent.com/Ayanami0730/deep_research_bench/{RESEARCH_REV}/data/prompt_data/query.jsonl"

FINANCE = [
    ("msft", "https://www.microsoft.com/en-us/Investor/earnings/FY-2026-Q1/press-release-webcast",
     "微软报告 Microsoft Cloud 季度收入 491 亿美元。Azure 及其他云服务营收按报告货币同比增长 40%，按固定汇率增长 39%。",
     [("Microsoft Cloud 的季度营收是多少？请只答数值，单位十亿美元。", "49.1"),
      ("Azure 及其他云服务按报告货币的同比增速是多少？请只答百分比。", "40%")]),
    ("goog", "https://www.sec.gov/Archives/edgar/data/1652044/000165204425000087/googexhibit991q32025.htm",
     "Alphabet 披露 Google Cloud 季度收入 152 亿美元，同比增长 34%。这里使用 Google Cloud 分部口径。",
     [("Google Cloud 季度营收是多少？请只答数值，单位十亿美元。", "15.2"),
      ("Google Cloud 季度营收的同比增速是多少？请只答百分比。", "34%")]),
    ("amzn", "https://ir.aboutamazon.com/news-release/news-release-details/2025/Amazon-com-Announces-Third-Quarter-Results/default.aspx",
     "亚马逊披露 AWS 分部销售额为 330 亿美元，同比增长 20%。该指标是单一业务分部的销售额。",
     [("AWS 季度销售额是多少？请只答数值，单位十亿美元。", "33"),
      ("AWS 季度销售额同比增长了多少？请只答百分比。", "20%")]),
]

def download(url, path):
    if not path.exists():
        with urlopen(url, timeout=120) as response:
            path.write_bytes(response.read())
    return path

def controlled_case(case_id, category, question, answer, document, source):
    return dict(id=case_id, category=category, question=question, answers=[answer],
                context=document, source=source)

def main():
    WORK.mkdir(exist_ok=True)
    archive = download(LONG_URL, WORK / "longbench-pinned.zip")
    research_file = download(RESEARCH_URL, WORK / "deepresearch-pinned.jsonl")
    cases = []
    filler = ("采集说明。本批资料固定财季结束日，对项目名称、币种、集团与分部范围都保留原披露定义。"
              "如果一道题问同比，优先核对同一报表中的同比口径。记录来源文件和核验位置，保留缺失项，避免跨口径比较。\n")
    for company, source, facts, questions in FINANCE:
        for index, (question, answer) in enumerate(questions):
            body = facts + "\n" + filler * 32 if index == 0 else filler * 16 + facts + "\n" + filler * 16
            cases.append(controlled_case(f"{company}-{index+1}", "finance-controlled",
                                         question, answer, body, source))

    with ZipFile(archive) as corpus:
        member = next(name for name in corpus.namelist() if name.endswith("/multifieldqa_zh.jsonl"))
        rows = corpus.read(member).decode("utf-8").splitlines()[:4]
    for index, row in enumerate(map(json.loads, rows)):
        cases.append(dict(id=f"longbench-zh-{index}", category="longbench-adapted",
                          question=row["input"], answers=row["answers"], context=row["context"],
                          source=f"https://huggingface.co/datasets/zai-org/LongBench/tree/{LONG_REV}"))

    cases += [
        controlled_case("stress-number", "synthetic-stress", "资料中唯一的校验编号是什么？", "MIDDLE-247",
                        filler * 17 + "唯一校验编号：MIDDLE-247。\n" + filler * 17, "synthetic"),
        controlled_case("stress-footnote", "synthetic-stress", "根据脚注，比较是否包含融资租赁？回答包含或不包含。",
                        "不包含", filler * 17 + "脚注：比较口径不包含融资租赁。\n" + filler * 17, "synthetic"),
    ]

    queries = {item["id"]: item for item in map(json.loads, research_file.read_text(encoding="utf-8").splitlines())}
    research = [
        dict(id="cloud-finance", question="比较微软、Alphabet 和亚马逊截至 2025 年 9 月 30 日季度的云业务披露。列出披露指标、同比增速和统计口径，附官方出处并指出可比性。", source="project"),
        *[dict(id=f"drb-{index}", question=queries[index]["prompt"], source=RESEARCH_URL) for index in (17, 70)],
    ]
    data = dict(compression=cases, research=research,
                sources=dict(longbench_sha256=sha256(archive.read_bytes()).hexdigest(),
                             deepresearch_sha256=sha256(research_file.read_bytes()).hexdigest()))
    (WORK / "benchmark-inputs.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Prepared {len(cases)} compression cases and {len(research)} research questions.")

if __name__ == "__main__":
    main()
