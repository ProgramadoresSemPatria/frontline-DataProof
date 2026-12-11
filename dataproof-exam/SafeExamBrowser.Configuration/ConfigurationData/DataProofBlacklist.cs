/*
 * Copyright (c) 2026 ETH Zürich, IT Services
 * Copyright (c) 2026 DataProof
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

using System;
using System.Collections.Generic;
using System.Linq;
using SafeExamBrowser.Settings.Applications;

namespace SafeExamBrowser.Configuration.ConfigurationData
{
	/// <summary>
	/// Centraliza a lista complementar de aplicativos proibidos do DataProof Exam
	/// nas categorias de acesso remoto, câmeras virtuais/gravação e assistentes/sobreposições de IA.
	/// </summary>
	internal static class DataProofBlacklist
	{
		internal static readonly string[] RemoteAccessExecutables =
		{
			"AnyDesk.exe",
			"mstsc.exe",
			"parsec.exe",
			"parsecd.exe",
			"pservice.exe",
			"quickassist.exe",
			"remote_assistance_host.exe",
			"remoting_host.exe",
			"remoting_native_messaging_host.exe",
			"rustdesk.exe",
			"supremo.exe",
			"supremohelper.exe",
			"supremoservice.exe",
			"TeamViewer.exe",
			"TeamViewer_Desktop.exe",
			"TeamViewer_Service.exe",
			"tv_w32.exe",
			"tv_x64.exe",
			"tvnserver.exe",
			"tvnviewer.exe",
			"UltraViewer.exe",
			"UltraViewer_Desktop.exe",
			"UltraViewer_Service.exe",
			"vncserver.exe",
			"vncserverui.exe",
			"vncviewer.exe",
			"winvnc.exe"
		};

		internal static readonly string[] VirtualCameraAndRecordingExecutables =
		{
			"Bandicam.exe",
			"bdcam.exe",
			"CamoStudio.exe",
			"DroidCamApp.exe",
			"EpocCamService.exe",
			"IriunWebcam.exe",
			"iVCam.exe",
			"ManyCam.exe",
			"NVIDIA Broadcast.exe",
			"obs32.exe",
			"obs64.exe",
			"ShareX.exe",
			"SnapCamera.exe",
			"SplitCam.exe",
			"Streamlabs Desktop.exe",
			"Streamlabs OBS.exe",
			"XSplit.Broadcaster.exe",
			"XSplit.VCam.exe"
		};

		internal static readonly string[] AiOverlayAndAssistantExecutables =
		{
			"ChatGPT.exe",
			"Claude.exe",
			"Cluely.exe",
			"Copilot.exe",
			"Cursor.exe",
			"DeepSeek.exe",
			"FinalRoundAI.exe",
			"Gemini.exe",
			"Grok.exe",
			"Interview Coder.exe",
			"InterviewCoder.exe",
			"InterviewCopilot.exe",
			"Jan.exe",
			"LM Studio.exe",
			"LockedInAI.exe",
			"ollama app.exe",
			"ollama.exe",
			"ParakeetAI.exe",
			"Perplexity.exe",
			"Pieces.exe",
			"PiecesOS.exe",
			"Poe.exe",
			"Raycast.exe",
			"Screenpipe.exe",
			"Ultracode.exe",
			"WhisprFlow.exe",
			"Windsurf.exe",
			"Wispr Flow.exe"
		};

		/// <summary>
		/// Adiciona à blacklist de configuração todos os executáveis obrigatórios do DataProof
		/// ainda ausentes, evitando duplicatas (comparação case-insensitive) e mantendo
		/// <c>AutoTerminate = false</c> para que o início seja bloqueado até o candidato fechá-los.
		/// </summary>
		internal static void AddMissingEntries(IList<BlacklistApplication> blacklist)
		{
			if (blacklist == null)
			{
				throw new ArgumentNullException(nameof(blacklist));
			}

			var allExecutables = RemoteAccessExecutables
				.Concat(VirtualCameraAndRecordingExecutables)
				.Concat(AiOverlayAndAssistantExecutables);

			foreach (var executable in allExecutables)
			{
				var alreadyPresent = blacklist.Any(a =>
					string.Equals(a.ExecutableName, executable, StringComparison.OrdinalIgnoreCase) &&
					string.Equals(a.OriginalName, executable, StringComparison.OrdinalIgnoreCase));

				if (!alreadyPresent)
				{
					blacklist.Add(new BlacklistApplication
					{
						AutoTerminate = false,
						ExecutableName = executable,
						OriginalName = executable
					});
				}
			}
		}
	}
}
