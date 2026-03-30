export function projectTransactionCard(summaryArtifact) {
  return {
    title: `${summaryArtifact.account.name} · ${summaryArtifact.context.merchant}`,
    status: summaryArtifact.status,
    amountCents: summaryArtifact.context.amountCents,
    customerMessage: summaryArtifact.context.customerMessage,
    approval: summaryArtifact.context.approval,
    balanceCheck: summaryArtifact.context.balanceCheck,
    creditCheck: summaryArtifact.context.creditCheck
  };
}
