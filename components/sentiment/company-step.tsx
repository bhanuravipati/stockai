import { NotRecorded, SourceLinks, Step } from "@/components/sentiment/parts";
import { Badge } from "@/components/ui/badge";
import { formatCr } from "@/lib/format";
import type { PackId, Report } from "@/lib/sentiment/types";
import { questionsFor } from "@/lib/sentiment/view";

const PACK_LABEL: Record<PackId, string> = {
  lender: "Lender questions",
  it_services: "IT services questions",
  pharma: "Pharma questions",
  government: "Government-owned questions",
};

const SIZE_LABEL = { large: "Large company", mid: "Mid-sized company", small: "Small company" };

export function CompanyStep({ report }: { report: Report }) {
  const { profile, questionPlan: plan, sources } = report;
  if (!profile) {
    return (
      <Step id="company" title="The company">
        <NotRecorded />
      </Step>
    );
  }

  const tags = [
    profile.sector,
    profile.industry,
    profile.size && SIZE_LABEL[profile.size],
    profile.marketCap ? formatCr(profile.marketCap / 1e7) : null,
    profile.governmentOwned && "Government-owned",
    profile.exportHeavy && "Earns much from abroad",
    profile.cyclical && "Swings with the economy",
    profile.recentlyListed && "Recently listed",
  ].filter((t): t is string => !!t);
  const texts = new Map(questionsFor(report).map((q) => [q.id, q.text]));

  return (
    <Step id="company" title="The company">
      <p className="text-sm">
        {profile.businessSummary.text}
        <SourceLinks ids={profile.businessSummary.sourceIds} sources={sources} />
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {tags.map((tag) => (
          <Badge key={tag} variant="outline">
            {tag}
          </Badge>
        ))}
      </div>

      {profile.revenueSources.length > 0 && (
        <>
          <h4 className="mt-4 mb-2 text-sm font-semibold">How it earns</h4>
          <ul className="space-y-1 text-sm">
            {profile.revenueSources.map((r) => (
              <li key={r.name}>
                <span className="font-medium">{r.name}:</span> {r.detail}
                <SourceLinks ids={r.sourceIds} sources={sources} />
              </li>
            ))}
          </ul>
        </>
      )}

      {plan && (
        <>
          <h4 className="mt-4 mb-2 text-sm font-semibold">Questions chosen for it</h4>
          <p className="text-sm text-muted-foreground">
            The standard list{plan.packs.length > 0 && `, plus ${plan.packs.map((p) => PACK_LABEL[p].toLowerCase()).join(" and ")}`}.
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {plan.added.map((q) => (
              <li key={q.id}>
                <Badge variant="secondary" className="mr-2">
                  Added
                </Badge>
                {q.text}
              </li>
            ))}
            {plan.notApplicable.map((n) => (
              <li key={n.questionId} className="text-muted-foreground">
                <Badge variant="outline" className="mr-2">
                  Left out
                </Badge>
                {texts.get(n.questionId) ?? n.questionId.replaceAll("_", " ")}: {n.reason}
              </li>
            ))}
          </ul>
        </>
      )}
    </Step>
  );
}
