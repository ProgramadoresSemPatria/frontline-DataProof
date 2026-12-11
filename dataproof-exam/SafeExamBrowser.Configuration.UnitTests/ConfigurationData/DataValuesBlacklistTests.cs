/*
 * Copyright (c) 2026 ETH Zürich, IT Services
 * Copyright (c) 2026 DataProof
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

using System;
using System.Linq;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using SafeExamBrowser.Configuration.ConfigurationData;

namespace SafeExamBrowser.Configuration.UnitTests.ConfigurationData
{
	[TestClass]
	public class DataValuesBlacklistTests
	{
		private DataValues sut;

		[TestInitialize]
		public void Initialize()
		{
			sut = new DataValues();
		}

		[TestMethod]
		public void LoadDefaultSettings_MustIncludeRemoteAccessBlacklist()
		{
			var expectedRemoteAccess = new[]
			{
				"AnyDesk.exe",
				"TeamViewer.exe",
				"TeamViewer_Desktop.exe",
				"TeamViewer_Service.exe",
				"rustdesk.exe",
				"parsecd.exe",
				"remoting_host.exe",
				"quickassist.exe",
				"UltraViewer.exe",
				"UltraViewer_Desktop.exe",
				"UltraViewer_Service.exe",
				"supremo.exe",
				"supremohelper.exe",
				"supremoservice.exe",
				"vncserver.exe",
				"vncviewer.exe",
				"mstsc.exe"
			};

			var settings = sut.LoadDefaultSettings();

			foreach (var executable in expectedRemoteAccess)
			{
				Assert.IsTrue(
					settings.Applications.Blacklist.Any(a => string.Equals(a.ExecutableName, executable, StringComparison.OrdinalIgnoreCase)),
					$"Acesso remoto obrigatório ausente da blacklist padrão: {executable}");
			}
		}

		[TestMethod]
		public void LoadDefaultSettings_MustIncludeVirtualCameraAndRecordingBlacklist()
		{
			var expectedVirtualCameras = new[]
			{
				"obs32.exe",
				"obs64.exe",
				"ManyCam.exe",
				"SnapCamera.exe",
				"SplitCam.exe",
				"CamoStudio.exe",
				"XSplit.VCam.exe",
				"NVIDIA Broadcast.exe",
				"DroidCamApp.exe",
				"IriunWebcam.exe"
			};

			var settings = sut.LoadDefaultSettings();

			foreach (var executable in expectedVirtualCameras)
			{
				Assert.IsTrue(
					settings.Applications.Blacklist.Any(a => string.Equals(a.ExecutableName, executable, StringComparison.OrdinalIgnoreCase)),
					$"Câmera virtual/gravação obrigatória ausente da blacklist padrão: {executable}");
			}
		}

		[TestMethod]
		public void LoadDefaultSettings_MustIncludeAiOverlayAndAssistantBlacklist()
		{
			var expectedAiApps = new[]
			{
				"Cluely.exe",
				"InterviewCoder.exe",
				"ChatGPT.exe",
				"Claude.exe",
				"Copilot.exe",
				"Perplexity.exe"
			};

			var settings = sut.LoadDefaultSettings();

			foreach (var executable in expectedAiApps)
			{
				Assert.IsTrue(
					settings.Applications.Blacklist.Any(a => string.Equals(a.ExecutableName, executable, StringComparison.OrdinalIgnoreCase)),
					$"Aplicativo de IA obrigatório ausente da blacklist padrão: {executable}");
			}
		}

		[TestMethod]
		public void LoadDefaultSettings_BlacklistMustNotContainDuplicatesOrAutoTerminate()
		{
			var settings = sut.LoadDefaultSettings();
			var blacklist = settings.Applications.Blacklist;

			Assert.IsTrue(blacklist.Count > 0, "A blacklist padrão não pode estar vazia.");

			foreach (var entry in blacklist)
			{
				Assert.IsFalse(string.IsNullOrWhiteSpace(entry.ExecutableName), "ExecutableName não pode ser vazio.");
				Assert.IsFalse(string.IsNullOrWhiteSpace(entry.OriginalName), "OriginalName não pode ser vazio.");
				Assert.IsFalse(entry.AutoTerminate, $"Entrada '{entry.ExecutableName}' deve manter AutoTerminate = false para bloqueio explícito no início.");
			}

			var distinctPairs = blacklist
				.Select(a => $"{a.ExecutableName.ToLowerInvariant()}|{a.OriginalName.ToLowerInvariant()}")
				.Distinct()
				.Count();

			Assert.AreEqual(blacklist.Count, distinctPairs, "A blacklist padrão contém entradas duplicadas.");
		}
	}
}
