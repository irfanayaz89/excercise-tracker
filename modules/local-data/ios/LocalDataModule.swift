import ExpoModulesCore
import Foundation

/// Keeps Trueline's own files out of iCloud and computer backups, so workout history, body
/// details, settings and proof photos really stay on this iPhone (as the app and its privacy
/// answers say). Marking a folder excludes everything in it, files made later included.
public class LocalDataModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LocalData")

    // As early as possible; the JS call at start-up repeats it in case this ran before a folder existed.
    OnCreate { Self.keepOffBackups() }

    Function("keepOffBackups") { () -> Bool in Self.keepOffBackups() }
  }

  /// Documents holds the SQLite history and settings, proof photos and recordings; Application
  /// Support holds anything else a library keeps. Caches and tmp are never backed up anyway.
  @discardableResult
  static func keepOffBackups() -> Bool {
    let fm = FileManager.default
    var ok = true
    for place in [FileManager.SearchPathDirectory.documentDirectory, .applicationSupportDirectory] {
      guard var url = fm.urls(for: place, in: .userDomainMask).first else { ok = false; continue }
      do {
        try fm.createDirectory(at: url, withIntermediateDirectories: true)
        if try url.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup == true { continue }
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try url.setResourceValues(values)
      } catch {
        ok = false
      }
    }
    return ok
  }
}
