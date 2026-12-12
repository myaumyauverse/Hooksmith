// Why: state and API actions for M11 automation rules, masked variables, templates, and jobs.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createRule,
  deleteRule,
  listJobs,
  listRules,
  listRuleTemplates,
  listVars,
  rerunRule,
  retryJob,
  updateRule,
  updateVars,
} from '../api/endpoints.js';

export function useRules(slug, manageToken, { active = false } = {}) {
  const [rules, setRules] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [vars, setVars] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [jobStatus, setJobStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadAll = useCallback(async () => {
    if (!slug || !manageToken) return;
    setLoading(true);
    setError(null);
    try {
      const [rulesRes, varsRes, jobsRes, tplRes] = await Promise.all([
        listRules(slug, manageToken),
        listVars(slug, manageToken),
        listJobs(slug, { status: jobStatus || undefined }, manageToken),
        listRuleTemplates(),
      ]);
      setRules(rulesRes.rules ?? []);
      setVars(varsRes.vars ?? []);
      setJobs(jobsRes.jobs ?? []);
      setTemplates(tplRes.templates ?? []);
    } catch (err) {
      setError(err.message || 'Could not load automation settings');
    } finally {
      setLoading(false);
    }
  }, [slug, manageToken, jobStatus]);

  useEffect(() => {
    if (active) loadAll();
  }, [active, loadAll]);

  const refreshJobs = useCallback(
    async (statusFilter = jobStatus) => {
      if (!slug || !manageToken) return;
      const res = await listJobs(slug, { status: statusFilter || undefined }, manageToken);
      setJobs(res.jobs ?? []);
    },
    [slug, manageToken, jobStatus],
  );

  const jobStatusRef = useRef(jobStatus);
  jobStatusRef.current = jobStatus;
  const applyJobEvent = useCallback((job) => {
    if (!job?.id) return;
    setJobs((prev) => {
      const idx = prev.findIndex((j) => j.id === job.id);
      // With a status filter on, a job that no longer matches leaves the list.
      const filter = jobStatusRef.current;
      if (filter && job.status !== filter)
        return idx === -1 ? prev : prev.filter((j) => j.id !== job.id);
      if (idx === -1) return [job, ...prev].slice(0, 100);
      const next = [...prev];
      next[idx] = job;
      return next;
    });
  }, []);

  const addRule = useCallback(
    async (input) => {
      const { rule } = await createRule(slug, input, manageToken);
      setRules((prev) => [...prev, rule]);
      return rule;
    },
    [slug, manageToken],
  );

  const toggleRule = useCallback(
    async (ruleId, enabled) => {
      const { rule } = await updateRule(slug, ruleId, { enabled }, manageToken);
      setRules((prev) => prev.map((r) => (r.id === ruleId ? rule : r)));
      return rule;
    },
    [slug, manageToken],
  );

  const saveRule = useCallback(
    async (ruleId, input) => {
      const { rule } = await updateRule(slug, ruleId, input, manageToken);
      setRules((prev) => prev.map((r) => (r.id === ruleId ? rule : r)));
      return rule;
    },
    [slug, manageToken],
  );

  const removeRule = useCallback(
    async (ruleId) => {
      await deleteRule(slug, ruleId, manageToken);
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
    },
    [slug, manageToken],
  );

  const rerun = useCallback(
    async (ruleId, body = { all: true }) => {
      const res = await rerunRule(slug, ruleId, body, manageToken);
      await refreshJobs();
      return res;
    },
    [slug, manageToken, refreshJobs],
  );

  const retry = useCallback(
    async (jobId) => {
      const { job } = await retryJob(jobId, manageToken);
      applyJobEvent(job);
      return job;
    },
    [manageToken, applyJobEvent],
  );

  const saveVar = useCallback(
    async (key, value) => {
      const res = await updateVars(slug, { set: { [key]: value } }, manageToken);
      setVars(res.vars ?? []);
    },
    [slug, manageToken],
  );

  const removeVar = useCallback(
    async (key) => {
      const res = await updateVars(slug, { unset: [key] }, manageToken);
      setVars(res.vars ?? []);
    },
    [slug, manageToken],
  );

  return {
    rules,
    templates,
    vars,
    jobs,
    jobStatus,
    setJobStatus,
    loading,
    error,
    reload: loadAll,
    refreshJobs,
    applyJobEvent,
    addRule,
    toggleRule,
    saveRule,
    removeRule,
    rerun,
    retry,
    saveVar,
    removeVar,
  };
}
