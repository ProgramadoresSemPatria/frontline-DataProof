/*
 * Copyright (c) 2026 ETH Zürich, IT Services
 * Copyright (c) 2026 DataProof
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

using CefSharp;
using SafeExamBrowser.Configuration.Contracts;
using SafeExamBrowser.Logging.Contracts;
using BrowserSettings = SafeExamBrowser.Settings.Browser.BrowserSettings;

namespace SafeExamBrowser.Browser.Handlers
{
	/// <summary>
	/// Gerencia permissões de acesso a câmera e microfone no CefSharp para origens autorizadas da prova DataProof,
	/// evitando bloqueios silenciosos no runtime Alloy e popups de permissão durante a sessão kiosk.
	/// </summary>
	internal class PermissionHandler : CefSharp.Handler.PermissionHandler
	{
		private const MediaAccessPermissionType ALLOWED_MEDIA_PERMISSIONS =
			MediaAccessPermissionType.DeviceAudioCapture | MediaAccessPermissionType.DeviceVideoCapture;

		private readonly ILogger logger;
		private readonly BrowserSettings settings;

		internal PermissionHandler(ILogger logger, BrowserSettings settings)
		{
			this.logger = logger;
			this.settings = settings;
		}

		protected override bool OnRequestMediaAccessPermission(
			IWebBrowser chromiumWebBrowser,
			IBrowser browser,
			IFrame frame,
			string requestingOrigin,
			MediaAccessPermissionType requestedPermissions,
			IMediaAccessCallback callback)
		{
			using (callback)
			{
				var grantedPermissions = requestedPermissions & ALLOWED_MEDIA_PERMISSIONS;
				var isOriginAllowed = DataProofProtocol.IsOriginAllowed(requestingOrigin, settings?.StartUrl);

				if (isOriginAllowed && grantedPermissions != MediaAccessPermissionType.None)
				{
					logger.Info($"Permissão de mídia concedida ({grantedPermissions}) para origem autorizada '{requestingOrigin}'.");
					callback.Continue(grantedPermissions);
				}
				else
				{
					logger.Warn($"Permissão de mídia negada ({requestedPermissions}) para origem '{requestingOrigin}'.");
					callback.Cancel();
				}

				return true;
			}
		}
	}
}
