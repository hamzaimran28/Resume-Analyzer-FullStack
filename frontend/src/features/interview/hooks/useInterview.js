import {
  getAllInterviewReports,
  generateInterviewReport,
  getInterviewReportbyId,
  generateResumePDF,
} from "../services/interview.api";
import { useContext } from "react";
import { InterviewContext } from "../interview.context";
import { useParams } from "react-router";
import { useEffect } from "react";

export const useInterview = () => {
  const context = useContext(InterviewContext);
  if (!context) {
    throw new Error("useInterview must be used within an InterviewProvider");
  }
  const { interviewId } = useParams();
  const { report, setReport, loading, setLoading, reports, setReports } =
    context;

  const generateReport = async ({
    jobDescription,
    selfDescription,
    resumeFile,
  }) => {
    setLoading(true);
    let response = null;
    try {
      response = await generateInterviewReport({
        jobDescription,
        selfDescription,
        resumeFile,
      });
      setReport(response?.interviewReport ?? null);
    } catch (err) {
      console.log(err);
    } finally {
      setLoading(false);
    }
    return response?.interviewReport ?? null;
  };

  const getReportById = async (id) => {
    let response = null;
    setLoading(true);
    try {
      response = await getInterviewReportbyId(id);
      setReport(response?.interviewReport ?? null);
    } catch (err) {
      console.log(err);
      setReport(null);
    } finally {
      setLoading(false);
    }
    return response?.interviewReport ?? null;
  };

  const getReports = async () => {
    let response = null;
    setLoading(true);
    try {
      response = await getAllInterviewReports();
      setReports(response?.interviewReports ?? []);
    } catch (err) {
      console.log(err);
    } finally {
      setLoading(false);
    }
    return response?.interviewReports ?? [];
  };

  const getResumePdf = async (interviewReportId) => {
    setLoading(true);
    let response = null;
    try {
      response = await generateResumePDF(interviewReportId);
      const url = window.URL.createObjectURL(
        new Blob([response], { type: "application/pdf" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `resume_${interviewReportId}.pdf`);
      document.body.appendChild(link);
      link.click();
    } catch (error) {
      console.log(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (interviewId) {
      getReportById(interviewId);
    } else {
      getReports();
    }
    // Only re-fetch when the route id changes; getReportById is stable enough for this flow
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interviewId]);

  return {
    loading,
    report,
    reports,
    generateReport,
    getReportById,
    getReports,
    getResumePdf,
  };
};
